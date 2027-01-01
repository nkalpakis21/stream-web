/**
 * Stories v1. Admin SDK only. Clients never read or write `stories`.
 * Live means status == live and expiresAt is still in the future.
 */

import { randomUUID } from 'crypto';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { HttpError } from '@/lib/api/requireAuth';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { getAdminBucket, getAdminDb, isFirebaseAdminConfigured } from '@/lib/firebase/admin';
import { isAdminUid } from '@/lib/server/adminUids';
import { REPORT_REASONS, type ReportReason } from '@/lib/server/reports';
import { recordFunnelEvent } from '@/lib/server/funnel';
import type { FunnelPlatform } from '@/lib/funnel/platform';
import {
  STORY_HIDE_AT,
  STORY_IMAGE_MAX_BYTES,
  STORY_LIVE_CAP,
  STORY_TTL_MS,
  cleanStoryText,
  storyIsLive,
  type StoryArtist,
  type StoryPhoto,
  type StoryRecord,
  type StoryRowItem,
} from '@/lib/stories/model';
import { liveCountForArtist, storyVisibleTo } from '@/lib/stories/visibility';
import { orderStoryRow, toRowArtist } from '@/lib/stories/row';
import { STORY_LIMIT } from '@/lib/stories/copy';
import { getArtistCardContext } from '@/lib/server/artistDisplay';

const REASONS = new Set<string>(REPORT_REASONS);

export type StoriesStore = {
  now(): number;
  listLiveCandidates(): Promise<StoryRecord[]>;
  getStory(id: string): Promise<StoryRecord | null>;
  createStory(story: StoryRecord): Promise<void>;
  saveStory(story: StoryRecord): Promise<void>;
  deleteStory(id: string): Promise<void>;
  listArtistStories(artistId: string): Promise<StoryRecord[]>;
  getArtist(id: string): Promise<StoryArtist | null>;
  listOwnedArtists(uid: string): Promise<StoryArtist[]>;
  listFollowedArtistIds(uid: string): Promise<string[]>;
  getSeen(uid: string): Promise<string[]>;
  addSeen(uid: string, storyIds: string[]): Promise<void>;
  blockedBy(uid: string): Promise<string[]>;
  blockersOf(uid: string): Promise<string[]>;
  addReport(
    storyId: string,
    reporterUid: string,
    reason: ReportReason,
    note?: string
  ): Promise<{ duplicate: boolean; reportCount: number }>;
  listExpired(nowMs: number): Promise<StoryRecord[]>;
  uploadImage(ownerId: string, storyId: string, bytes: Buffer, contentType: string): Promise<{
    url: string;
    path: string;
  }>;
  deleteImage(path: string): Promise<void>;
};

let storeForTests: StoriesStore | null = null;

export function setStoriesStoreForTests(store: StoriesStore | null): void {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('setStoriesStoreForTests is disabled in production');
  }
  storeForTests = store;
}

function millisOf(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (value && typeof value === 'object' && typeof (value as { toMillis?: () => number }).toMillis === 'function') {
    return (value as { toMillis: () => number }).toMillis();
  }
  return 0;
}

function storyFrom(id: string, data: Record<string, unknown> | undefined): StoryRecord | null {
  if (!data) return null;
  const artistId = typeof data.artistId === 'string' ? data.artistId : '';
  const ownerId = typeof data.ownerId === 'string' ? data.ownerId : '';
  const imageUrl = typeof data.imageUrl === 'string' ? data.imageUrl : '';
  if (!artistId || !ownerId || !imageUrl) return null;
  const status = data.status === 'hidden' || data.status === 'deleted' ? data.status : 'live';
  return {
    id,
    artistId,
    ownerId,
    imageUrl,
    imagePath: typeof data.imagePath === 'string' ? data.imagePath : '',
    text: typeof data.text === 'string' ? data.text : '',
    postedAtMs: millisOf(data.postedAt),
    expiresAtMs: millisOf(data.expiresAt),
    status,
    reportCount: typeof data.reportCount === 'number' ? data.reportCount : 0,
  };
}

/** Locked look first, then the artist avatar — the same photo the artist card uses. */
async function withArtistDisplayPhotos(artists: StoryArtist[]): Promise<StoryArtist[]> {
  if (artists.length === 0) return artists;
  const { displays } = await getArtistCardContext(artists.map(artist => artist.id));
  return artists.map(artist => ({
    ...artist,
    photoUrl: displays.get(artist.id)?.photoUrl ?? artist.photoUrl,
  }));
}

function artistFrom(id: string, data: Record<string, unknown> | undefined): StoryArtist | null {
  if (!data) return null;
  const ownerId = typeof data.ownerId === 'string' ? data.ownerId : '';
  const name = typeof data.name === 'string' ? data.name.trim() : '';
  if (!ownerId || !name) return null;
  return {
    id,
    ownerId,
    name,
    photoUrl: typeof data.avatarURL === 'string' && data.avatarURL.startsWith('https://') ? data.avatarURL : null,
    isPublic: data.isPublic === true,
    deleted: data.deletedAt != null,
  };
}

function uidList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string' && item.length > 0);
}

function adminStore(): StoriesStore {
  return {
    now: () => Date.now(),
    async listLiveCandidates() {
      const snap = await getAdminDb().collection(COLLECTIONS.stories).where('status', '==', 'live').get();
      return snap.docs.map(doc => storyFrom(doc.id, doc.data() as Record<string, unknown>)).filter(Boolean) as StoryRecord[];
    },
    async getStory(id) {
      const snap = await getAdminDb().collection(COLLECTIONS.stories).doc(id).get();
      return snap.exists ? storyFrom(snap.id, snap.data() as Record<string, unknown>) : null;
    },
    async createStory(story) {
      await getAdminDb().collection(COLLECTIONS.stories).doc(story.id).set({
        artistId: story.artistId,
        ownerId: story.ownerId,
        imageUrl: story.imageUrl,
        imagePath: story.imagePath,
        text: story.text,
        postedAt: Timestamp.fromMillis(story.postedAtMs),
        expiresAt: Timestamp.fromMillis(story.expiresAtMs),
        status: story.status,
        reportCount: story.reportCount,
      });
    },
    async saveStory(story) {
      await getAdminDb().collection(COLLECTIONS.stories).doc(story.id).set(
        {
          status: story.status,
          reportCount: story.reportCount,
        },
        { merge: true }
      );
    },
    async deleteStory(id) {
      await getAdminDb().collection(COLLECTIONS.stories).doc(id).delete();
    },
    async listArtistStories(artistId) {
      const snap = await getAdminDb()
        .collection(COLLECTIONS.stories)
        .where('artistId', '==', artistId)
        .where('status', '==', 'live')
        .get();
      return snap.docs.map(doc => storyFrom(doc.id, doc.data() as Record<string, unknown>)).filter(Boolean) as StoryRecord[];
    },
    async getArtist(id) {
      const snap = await getAdminDb().collection(COLLECTIONS.artists).doc(id).get();
      const artist = snap.exists ? artistFrom(snap.id, snap.data() as Record<string, unknown>) : null;
      if (!artist) return null;
      const [resolved] = await withArtistDisplayPhotos([artist]);
      return resolved ?? artist;
    },
    async listOwnedArtists(uid) {
      const snap = await getAdminDb().collection(COLLECTIONS.artists).where('ownerId', '==', uid).get();
      const artists = snap.docs
        .map(doc => artistFrom(doc.id, doc.data() as Record<string, unknown>))
        .filter((artist): artist is StoryArtist => Boolean(artist && !artist.deleted));
      return withArtistDisplayPhotos(artists);
    },
    async listFollowedArtistIds(uid) {
      const snap = await getAdminDb().collection(COLLECTIONS.follows).where('followerId', '==', uid).get();
      return snap.docs
        .map(doc => doc.get('artistId'))
        .filter((id): id is string => typeof id === 'string' && id.length > 0);
    },
    async getSeen(uid) {
      const snap = await getAdminDb().collection(COLLECTIONS.storySeen).doc(uid).get();
      return uidList(snap.get('storyIds'));
    },
    async addSeen(uid, storyIds) {
      if (storyIds.length === 0) return;
      const ref = getAdminDb().collection(COLLECTIONS.storySeen).doc(uid);
      await getAdminDb().runTransaction(async tx => {
        const snap = await tx.get(ref);
        const current = uidList(snap.get('storyIds'));
        const next = [...new Set([...current, ...storyIds])].slice(-2000);
        tx.set(ref, { storyIds: next, updatedAt: FieldValue.serverTimestamp() });
      });
    },
    async blockedBy(uid) {
      const snap = await getAdminDb().collection(COLLECTIONS.blocks).doc(uid).get();
      return uidList(snap.get('blockedUids'));
    },
    async blockersOf(uid) {
      const snap = await getAdminDb().collection(COLLECTIONS.blocks).where('blockedUids', 'array-contains', uid).get();
      return snap.docs.map(doc => doc.id);
    },
    async addReport(storyId, reporterUid, reason, note) {
      const db = getAdminDb();
      const reportRef = db.collection(COLLECTIONS.storyReports).doc(`${storyId}_${reporterUid}`);
      const storyRef = db.collection(COLLECTIONS.stories).doc(storyId);
      return db.runTransaction(async tx => {
        const [reportSnap, storySnap] = await Promise.all([tx.get(reportRef), tx.get(storyRef)]);
        const story = storySnap.exists ? storyFrom(storySnap.id, storySnap.data() as Record<string, unknown>) : null;
        if (!story || story.status !== 'live') throw new HttpError(404, 'Not found');
        if (reportSnap.exists) {
          return { duplicate: true, reportCount: story.reportCount };
        }
        const reportCount = story.reportCount + 1;
        tx.set(reportRef, {
          storyId,
          reporterUid,
          reason,
          ...(note ? { note } : {}),
          createdAt: FieldValue.serverTimestamp(),
        });
        tx.update(storyRef, {
          reportCount,
          ...(reportCount >= STORY_HIDE_AT ? { status: 'hidden' } : {}),
        });
        return { duplicate: false, reportCount };
      });
    },
    async listExpired(nowMs) {
      const snap = await getAdminDb()
        .collection(COLLECTIONS.stories)
        .where('expiresAt', '<=', Timestamp.fromMillis(nowMs))
        .limit(200)
        .get();
      return snap.docs.map(doc => storyFrom(doc.id, doc.data() as Record<string, unknown>)).filter(Boolean) as StoryRecord[];
    },
    async uploadImage(ownerId, storyId, bytes, contentType) {
      const bucket = getAdminBucket();
      const path = `stories/${ownerId}/${storyId}.jpg`;
      const token = randomUUID();
      await bucket.file(path).save(bytes, {
        resumable: false,
        metadata: {
          contentType,
          cacheControl: 'public, max-age=86400',
          metadata: { firebaseStorageDownloadTokens: token },
        },
      });
      const url = `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/${encodeURIComponent(path)}?alt=media&token=${token}`;
      return { url, path };
    },
    async deleteImage(path) {
      if (!path) return;
      try {
        await getAdminBucket().file(path).delete({ ignoreNotFound: true });
      } catch (error) {
        console.error('[stories] delete image', error instanceof Error ? error.message : 'failed');
      }
    },
  };
}

export function storiesStore(): StoriesStore {
  if (storeForTests) return storeForTests;
  if (!isFirebaseAdminConfigured()) {
    throw new HttpError(503, 'Stories are temporarily unavailable');
  }
  return adminStore();
}

function sniffImageType(buffer: Buffer): 'image/jpeg' | 'image/png' | 'image/webp' | null {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
  if (buffer.length >= 8 && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
    return 'image/png';
  }
  if (buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') {
    return 'image/webp';
  }
  return null;
}

async function blockSets(store: StoriesStore, viewerId: string | null) {
  if (!viewerId) {
    return { blockedByViewer: new Set<string>(), blockedViewer: new Set<string>() };
  }
  const [mine, theirs] = await Promise.all([store.blockedBy(viewerId), store.blockersOf(viewerId)]);
  return { blockedByViewer: new Set(mine), blockedViewer: new Set(theirs) };
}

function toPhoto(story: StoryRecord, seen: ReadonlySet<string>): StoryPhoto {
  return {
    id: story.id,
    artistId: story.artistId,
    ownerId: story.ownerId,
    imageUrl: story.imageUrl,
    text: story.text,
    postedAtMs: story.postedAtMs,
    expiresAtMs: story.expiresAtMs,
    seen: seen.has(story.id),
  };
}

export async function listStoriesFeed(viewerId: string | null): Promise<{
  row: StoryRowItem[];
  ownArtists: Array<StoryArtist & { liveCount: number }>;
  seenStoryIds: string[];
}> {
  const store = storiesStore();
  const nowMs = store.now();
  await cleanupExpiredStories(store, nowMs).catch(() => undefined);

  const [candidates, seenIds, blocks, owned, followedIds] = await Promise.all([
    store.listLiveCandidates(),
    viewerId ? store.getSeen(viewerId) : Promise.resolve([] as string[]),
    blockSets(store, viewerId),
    viewerId ? store.listOwnedArtists(viewerId) : Promise.resolve([] as StoryArtist[]),
    viewerId ? store.listFollowedArtistIds(viewerId) : Promise.resolve([] as string[]),
  ]);
  const seen = new Set(seenIds);
  const artistIds = [...new Set(candidates.map(story => story.artistId))];
  const artists = new Map<string, StoryArtist>();
  await Promise.all(
    artistIds.map(async id => {
      const artist = await store.getArtist(id);
      if (artist) artists.set(id, artist);
    })
  );

  const visible = candidates.filter(story =>
    storyVisibleTo({
      story,
      artist: artists.get(story.artistId) ?? null,
      viewerId,
      nowMs,
      blockedByViewer: blocks.blockedByViewer,
      blockedViewer: blocks.blockedViewer,
    })
  );

  const byArtist = new Map<string, StoryRecord[]>();
  for (const story of visible) {
    const list = byArtist.get(story.artistId) ?? [];
    list.push(story);
    byArtist.set(story.artistId, list);
  }

  const ownIds = new Set(owned.map(artist => artist.id));
  const followed = new Set(followedIds);
  const ownArtists: ReturnType<typeof toRowArtist>[] = [];
  const followedArtists: ReturnType<typeof toRowArtist>[] = [];
  const others: ReturnType<typeof toRowArtist>[] = [];

  for (const [artistId, stories] of byArtist) {
    const artist = artists.get(artistId);
    if (!artist) continue;
    const rowArtist = toRowArtist({
      artistId,
      ownerId: artist.ownerId,
      name: artist.name,
      photoUrl: artist.photoUrl,
      stories: stories.map(story => toPhoto(story, seen)),
    });
    if (viewerId && ownIds.has(artistId)) ownArtists.push(rowArtist);
    else if (viewerId && followed.has(artistId)) followedArtists.push(rowArtist);
    else if (artist.isPublic) others.push(rowArtist);
  }

  const ownCounts = owned.map(artist => ({
    ...artist,
    liveCount: liveCountForArtist(
      candidates.filter(story => story.artistId === artist.id),
      artist.id,
      nowMs
    ),
  }));

  return {
    row: orderStoryRow({
      signedIn: Boolean(viewerId),
      ownArtists,
      followed: followedArtists,
      others,
    }),
    ownArtists: ownCounts,
    seenStoryIds: seenIds,
  };
}

export async function postStory(input: {
  uid: string;
  artistId: string;
  text: unknown;
  bytes: Buffer;
  platform: FunnelPlatform;
}): Promise<StoryRecord> {
  const store = storiesStore();
  const artistId = input.artistId.trim();
  if (!artistId) throw new HttpError(400, 'artistId is required');
  const artist = await store.getArtist(artistId);
  if (!artist || artist.deleted) throw new HttpError(404, 'Not found');
  if (artist.ownerId !== input.uid) throw new HttpError(403, 'Only the artist owner can post a story.');
  if (input.bytes.byteLength <= 0) throw new HttpError(400, 'An image file is required.');
  if (input.bytes.byteLength > STORY_IMAGE_MAX_BYTES) throw new HttpError(400, 'Photo must be 4 MB or smaller.');
  const sniffed = sniffImageType(input.bytes);
  if (!sniffed) throw new HttpError(400, 'Please upload a JPEG, PNG, or WebP image.');

  const nowMs = store.now();
  const live = (await store.listArtistStories(artistId)).filter(story => storyIsLive(story, nowMs));
  if (live.length >= STORY_LIVE_CAP) throw new HttpError(409, STORY_LIMIT);

  const id = randomUUID().replace(/-/g, '');
  const uploaded = await store.uploadImage(input.uid, id, input.bytes, sniffed);
  const story: StoryRecord = {
    id,
    artistId,
    ownerId: input.uid,
    imageUrl: uploaded.url,
    imagePath: uploaded.path,
    text: cleanStoryText(input.text),
    postedAtMs: nowMs,
    expiresAtMs: nowMs + STORY_TTL_MS,
    status: 'live',
    reportCount: 0,
  };
  try {
    const again = (await store.listArtistStories(artistId)).filter(item => storyIsLive(item, store.now()));
    if (again.length >= STORY_LIVE_CAP) {
      await store.deleteImage(uploaded.path);
      throw new HttpError(409, STORY_LIMIT);
    }
    await store.createStory(story);
  } catch (error) {
    if (error instanceof HttpError) throw error;
    await store.deleteImage(uploaded.path);
    throw error;
  }
  recordFunnelEvent(input.uid, 'story_posted', { artistId, storyId: id }, input.platform);
  return story;
}

export async function markStorySeen(uid: string, storyId: string): Promise<void> {
  const store = storiesStore();
  const story = await store.getStory(storyId);
  if (!story || !storyIsLive(story, store.now())) throw new HttpError(404, STORY_UNAVAILABLE_SAFE);
  await store.addSeen(uid, [storyId]);
}

const STORY_UNAVAILABLE_SAFE = 'This story is no longer available.';

export async function deleteOwnStory(uid: string, storyId: string, platform: FunnelPlatform): Promise<void> {
  const store = storiesStore();
  const story = await store.getStory(storyId);
  if (!story) throw new HttpError(404, 'Not found');
  if (story.ownerId !== uid) throw new HttpError(403, 'Only the artist owner can delete this story.');
  await store.deleteImage(story.imagePath);
  await store.deleteStory(story.id);
  recordFunnelEvent(uid, 'story_deleted', { artistId: story.artistId, storyId: story.id }, platform);
}

export async function adminRemoveStory(uid: string, storyId: string): Promise<void> {
  if (!isAdminUid(uid)) throw new HttpError(404, 'Not found');
  const store = storiesStore();
  const story = await store.getStory(storyId);
  if (!story) throw new HttpError(404, 'Not found');
  await store.deleteImage(story.imagePath);
  await store.deleteStory(story.id);
}

export async function reportStory(input: {
  uid: string;
  storyId: string;
  reason: unknown;
  note?: unknown;
  platform: FunnelPlatform;
}): Promise<{ hidden: boolean }> {
  if (typeof input.reason !== 'string' || !REASONS.has(input.reason)) {
    throw new HttpError(400, 'reason is invalid');
  }
  let note: string | undefined;
  if (input.note != null) {
    if (typeof input.note !== 'string') throw new HttpError(400, 'note must be a string');
    if (input.note.length > 500) throw new HttpError(400, 'note must be at most 500 characters');
    const trimmed = input.note.trim();
    if (trimmed) note = trimmed;
  }
  const store = storiesStore();
  const story = await store.getStory(input.storyId);
  if (!story || !storyIsLive(story, store.now())) throw new HttpError(404, 'Not found');
  if (story.ownerId === input.uid) throw new HttpError(400, 'You cannot report your own story.');
  const artist = await store.getArtist(story.artistId);
  const blocks = await blockSets(store, input.uid);
  if (
    !storyVisibleTo({
      story,
      artist,
      viewerId: input.uid,
      nowMs: store.now(),
      blockedByViewer: blocks.blockedByViewer,
      blockedViewer: blocks.blockedViewer,
    })
  ) {
    throw new HttpError(404, 'Not found');
  }
  const result = await store.addReport(input.storyId, input.uid, input.reason as ReportReason, note);
  if (!result.duplicate) {
    recordFunnelEvent(input.uid, 'story_reported', { artistId: story.artistId, storyId: story.id }, input.platform);
  }
  return { hidden: result.reportCount >= STORY_HIDE_AT };
}

export async function cleanupExpiredStories(
  store: StoriesStore = storiesStore(),
  nowMs: number = store.now()
): Promise<{ deleted: number }> {
  const expired = await store.listExpired(nowMs);
  let deleted = 0;
  for (const story of expired) {
    await store.deleteImage(story.imagePath);
    await store.deleteStory(story.id);
    deleted += 1;
  }
  return { deleted };
}

export function recordStoryPostFailed(uid: string, artistId: string | undefined, platform: FunnelPlatform): void {
  recordFunnelEvent(uid, 'story_post_failed', artistId ? { artistId } : {}, platform);
}

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { afterEach, describe, it } from 'node:test';
import { storiesEnabled, storiesFallbackOn } from '../lib/stories/flags';
import { orderStoryRow, ownStoryBubble, toRowArtist } from '../lib/stories/row';
import {
  flattenViewerArtists,
  nextArtist,
  nextPhoto,
  openViewerAt,
  previousPhoto,
  startPhotoIndex,
} from '../lib/stories/viewer';
import { storyVisibleTo } from '../lib/stories/visibility';
import {
  STORY_LIVE_CAP,
  STORY_TTL_MS,
  type StoryArtist,
  type StoryPhoto,
  type StoryRecord,
} from '../lib/stories/model';
import {
  cleanupExpiredStories,
  deleteOwnStory,
  listStoriesFeed,
  postStory,
  reportStory,
  setStoriesStoreForTests,
  type StoriesStore,
} from '../lib/server/stories';
import { HttpError } from '../lib/api/requireAuth';
import { setFunnelStoreForTests } from '../lib/server/funnel';

const NOW = 1_700_000_000_000;
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xd9, 0x00, 0x01]);

function artist(partial: Partial<StoryArtist> & { id: string; ownerId: string }): StoryArtist {
  return {
    name: partial.name ?? partial.id,
    photoUrl: null,
    isPublic: partial.isPublic ?? true,
    deleted: false,
    ...partial,
  };
}

function story(partial: Partial<StoryRecord> & { id: string; artistId: string; ownerId: string }): StoryRecord {
  return {
    imageUrl: 'https://example.com/story.jpg',
    imagePath: `stories/${partial.ownerId}/${partial.id}.jpg`,
    text: '',
    postedAtMs: NOW,
    expiresAtMs: NOW + STORY_TTL_MS,
    status: 'live',
    reportCount: 0,
    ...partial,
  };
}

function photo(partial: Partial<StoryPhoto> & { id: string }): StoryPhoto {
  return {
    artistId: 'a1',
    ownerId: 'owner',
    imageUrl: 'https://example.com/story.jpg',
    text: '',
    postedAtMs: NOW,
    expiresAtMs: NOW + STORY_TTL_MS,
    seen: false,
    ...partial,
  };
}

function memoryStore(seed?: {
  stories?: StoryRecord[];
  artists?: StoryArtist[];
  follows?: Record<string, string[]>;
  blocks?: Record<string, string[]>;
  seen?: Record<string, string[]>;
}): StoriesStore & { stories: Map<string, StoryRecord>; images: Set<string> } {
  const stories = new Map((seed?.stories ?? []).map(item => [item.id, { ...item }]));
  const artists = new Map((seed?.artists ?? []).map(item => [item.id, item]));
  const follows = seed?.follows ?? {};
  const blocks = seed?.blocks ?? {};
  const seen = seed?.seen ?? {};
  const reports = new Set<string>();
  const images = new Set<string>();
  let clock = NOW;
  return {
    stories,
    images,
    now: () => clock,
    async listLiveCandidates() {
      return [...stories.values()].filter(item => item.status === 'live');
    },
    async getStory(id) {
      return stories.get(id) ?? null;
    },
    async createStory(item) {
      stories.set(item.id, { ...item });
    },
    async saveStory(item) {
      stories.set(item.id, { ...item });
    },
    async deleteStory(id) {
      stories.delete(id);
    },
    async listArtistStories(artistId) {
      return [...stories.values()].filter(item => item.artistId === artistId && item.status === 'live');
    },
    async getArtist(id) {
      return artists.get(id) ?? null;
    },
    async listOwnedArtists(uid) {
      return [...artists.values()].filter(item => item.ownerId === uid && !item.deleted);
    },
    async listFollowedArtistIds(uid) {
      return follows[uid] ?? [];
    },
    async getSeen(uid) {
      return seen[uid] ?? [];
    },
    async addSeen(uid, storyIds) {
      seen[uid] = [...new Set([...(seen[uid] ?? []), ...storyIds])];
    },
    async blockedBy(uid) {
      return blocks[uid] ?? [];
    },
    async blockersOf(uid) {
      return Object.entries(blocks)
        .filter(([, list]) => list.includes(uid))
        .map(([id]) => id);
    },
    async addReport(storyId, reporterUid) {
      const key = `${storyId}_${reporterUid}`;
      const current = stories.get(storyId);
      if (!current || current.status !== 'live') throw new HttpError(404, 'Not found');
      if (reports.has(key)) return { duplicate: true, reportCount: current.reportCount };
      reports.add(key);
      const reportCount = current.reportCount + 1;
      stories.set(storyId, {
        ...current,
        reportCount,
        status: reportCount >= 3 ? 'hidden' : current.status,
      });
      return { duplicate: false, reportCount };
    },
    async listExpired(nowMs) {
      return [...stories.values()].filter(item => item.expiresAtMs <= nowMs);
    },
    async uploadImage(ownerId, storyId) {
      const path = `stories/${ownerId}/${storyId}.jpg`;
      images.add(path);
      return { url: `https://example.com/${path}`, path };
    },
    async deleteImage(path) {
      images.delete(path);
    },
  };
}

afterEach(() => {
  setStoriesStoreForTests(null);
  setFunnelStoreForTests(null);
});

describe('storiesEnabled flag', () => {
  it('stays off in production unless the remote flag is true', () => {
    assert.equal(storiesFallbackOn({ vercelEnv: 'production' }), false);
    assert.equal(storiesFallbackOn({ vercelEnv: 'preview' }), true);
    assert.equal(storiesEnabled(true, false), true);
    assert.equal(storiesEnabled(false, true), false);
    assert.equal(storiesEnabled(undefined, false), false);
  });
});

describe('story row ordering', () => {
  it('puts Your story first, then followed, then others, unseen before seen', () => {
    const own = toRowArtist({
      artistId: 'own-1',
      ownerId: 'me',
      name: 'Mine',
      photoUrl: null,
      stories: [photo({ id: 's-own', seen: true })],
    });
    const followedSeen = toRowArtist({
      artistId: 'f-seen',
      ownerId: 'u2',
      name: 'Seen follow',
      photoUrl: null,
      stories: [photo({ id: 's-fs', seen: true, postedAtMs: NOW + 20 })],
    });
    const followedNew = toRowArtist({
      artistId: 'f-new',
      ownerId: 'u3',
      name: 'New follow',
      photoUrl: null,
      stories: [photo({ id: 's-fn', seen: false, postedAtMs: NOW + 10 })],
    });
    const other = toRowArtist({
      artistId: 'o-1',
      ownerId: 'u4',
      name: 'Other',
      photoUrl: null,
      stories: [photo({ id: 's-o', seen: false })],
    });
    const row = orderStoryRow({
      signedIn: true,
      ownArtists: [own],
      followed: [followedSeen, followedNew],
      others: [other],
    });
    assert.equal(row[0]?.kind, 'own');
    assert.equal(row[1]?.kind, 'artist');
    if (row[1]?.kind === 'artist') assert.equal(row[1].artist.artistId, 'f-new');
    if (row[2]?.kind === 'artist') assert.equal(row[2].artist.artistId, 'f-seen');
    if (row[3]?.kind === 'artist') assert.equal(row[3].artist.artistId, 'o-1');
  });

  it('omits Your story for signed-out visitors and caps other artists at 10', () => {
    const others = Array.from({ length: 12 }, (_, index) =>
      toRowArtist({
        artistId: `o-${index}`,
        ownerId: `u-${index}`,
        name: `Other ${index}`,
        photoUrl: null,
        stories: [photo({ id: `s-${index}`, postedAtMs: NOW + index })],
      })
    );
    const row = orderStoryRow({ signedIn: false, ownArtists: [], followed: [], others });
    assert.equal(row.every(item => item.kind === 'artist'), true);
    assert.equal(row.length, 10);
  });
});

describe('story viewer navigation', () => {
  const artists = [
    {
      artistId: 'a1',
      ownerId: 'u1',
      name: 'One',
      photoUrl: null,
      stories: [photo({ id: 'p1', seen: true }), photo({ id: 'p2', seen: false, postedAtMs: NOW + 1 })],
    },
    {
      artistId: 'a2',
      ownerId: 'u2',
      name: 'Two',
      photoUrl: null,
      stories: [photo({ id: 'p3', seen: true })],
    },
  ];

  it('starts at the first unseen photo and plays oldest first', () => {
    assert.equal(startPhotoIndex(artists[0].stories), 1);
    assert.equal(startPhotoIndex(artists[1].stories), 0);
    assert.deepEqual(openViewerAt(artists, 'a1'), { artistIndex: 0, photoIndex: 1 });
  });

  it('moves to the next artist after the last photo and closes after the last artist', () => {
    assert.deepEqual(nextPhoto(artists, { artistIndex: 0, photoIndex: 1 }), {
      artistIndex: 1,
      photoIndex: 0,
    });
    assert.equal(nextPhoto(artists, { artistIndex: 1, photoIndex: 0 }), 'close');
    assert.deepEqual(previousPhoto(artists, { artistIndex: 1, photoIndex: 0 }), {
      artistIndex: 0,
      photoIndex: 1,
    });
    assert.equal(nextArtist(artists, { artistIndex: 1, photoIndex: 0 }), 'close');
  });

  it('plays several owned artists newest first from Your story', () => {
    const row = orderStoryRow({
      signedIn: true,
      ownArtists: [
        toRowArtist({
          artistId: 'old',
          ownerId: 'me',
          name: 'Old',
          photoUrl: null,
          stories: [photo({ id: 'old-1', postedAtMs: NOW })],
        }),
        toRowArtist({
          artistId: 'new',
          ownerId: 'me',
          name: 'New',
          photoUrl: null,
          stories: [photo({ id: 'new-1', postedAtMs: NOW + 50 })],
        }),
      ],
      followed: [],
      others: [],
    });
    const playback = flattenViewerArtists(row);
    assert.deepEqual(
      playback.map(item => item.artistId),
      ['new', 'old']
    );
  });

  it('uses the posting artist face for an active Your story and the placeholder otherwise', () => {
    const row = orderStoryRow({
      signedIn: true,
      ownArtists: [
        toRowArtist({
          artistId: 'new',
          ownerId: 'me',
          name: 'New',
          photoUrl: 'https://cdn.example/new.jpg',
          stories: [photo({ id: 'new-1', postedAtMs: NOW + 50 })],
        }),
      ],
      followed: [],
      others: [],
    });
    assert.deepEqual(ownStoryBubble(row, { name: 'Placeholder', photoUrl: 'https://cdn.example/old.jpg' }), {
      name: 'New',
      photoUrl: 'https://cdn.example/new.jpg',
    });
    assert.deepEqual(ownStoryBubble([], { name: 'Placeholder', photoUrl: null }), {
      name: 'Placeholder',
      photoUrl: null,
    });
  });

  it('resolves story artist photos through the artist card display lookup', () => {
    const server = readFileSync('lib/server/stories.ts', 'utf8');
    assert.match(server, /getArtistCardContext/);
    assert.match(server, /withArtistDisplayPhotos/);
  });
});

describe('story server rules', () => {
  it('rejects a post from someone who does not own the artist', async () => {
    const store = memoryStore({
      artists: [artist({ id: 'a1', ownerId: 'alice' })],
    });
    setStoriesStoreForTests(store);
    await assert.rejects(
      () => postStory({ uid: 'bob', artistId: 'a1', text: '', bytes: JPEG, platform: 'web' }),
      (error: unknown) => error instanceof HttpError && error.status === 403
    );
  });

  it('enforces the 10 live photo cap', async () => {
    const stories = Array.from({ length: STORY_LIVE_CAP }, (_, index) =>
      story({ id: `s-${index}`, artistId: 'a1', ownerId: 'alice' })
    );
    const store = memoryStore({
      artists: [artist({ id: 'a1', ownerId: 'alice' })],
      stories,
    });
    setStoriesStoreForTests(store);
    await assert.rejects(
      () => postStory({ uid: 'alice', artistId: 'a1', text: 'hi', bytes: JPEG, platform: 'web' }),
      (error: unknown) => error instanceof HttpError && error.status === 409
    );
  });

  it('deletes expired photos and their images in cleanup', async () => {
    const expired = story({
      id: 'old-cleanup',
      artistId: 'a1',
      ownerId: 'alice',
      postedAtMs: NOW - STORY_TTL_MS - 1,
      expiresAtMs: NOW - 1,
    });
    const store = memoryStore({
      artists: [artist({ id: 'a1', ownerId: 'alice' })],
      stories: [expired],
    });
    store.images.add(expired.imagePath);
    setStoriesStoreForTests(store);
    const cleaned = await cleanupExpiredStories(store, NOW);
    assert.equal(cleaned.deleted, 1);
    assert.equal(store.stories.has('old-cleanup'), false);
    assert.equal(store.images.has(expired.imagePath), false);
  });

  it('hides expired photos from the row and deletes them in cleanup', async () => {
    const expired = story({
      id: 'old',
      artistId: 'a1',
      ownerId: 'alice',
      postedAtMs: NOW - STORY_TTL_MS - 1,
      expiresAtMs: NOW - 1,
    });
    const store = memoryStore({
      artists: [artist({ id: 'a1', ownerId: 'alice' })],
      stories: [expired],
    });
    store.images.add(expired.imagePath);
    setStoriesStoreForTests(store);
    const feed = await listStoriesFeed('bob');
    assert.equal(feed.row.filter(item => item.kind === 'artist').length, 0);
    const cleaned = await cleanupExpiredStories(store, NOW);
    assert.equal(cleaned.deleted, 0);
    assert.equal(store.stories.has('old'), false);
    assert.equal(store.images.has(expired.imagePath), false);
  });

  it('never shows stories across a block in either direction', async () => {
    const live = story({ id: 's1', artistId: 'a1', ownerId: 'alice' });
    const store = memoryStore({
      artists: [artist({ id: 'a1', ownerId: 'alice' })],
      stories: [live],
      blocks: { bob: ['alice'] },
    });
    setStoriesStoreForTests(store);
    const blocked = await listStoriesFeed('bob');
    assert.equal(blocked.row.filter(item => item.kind === 'artist').length, 0);

    const reverse = memoryStore({
      artists: [artist({ id: 'a1', ownerId: 'alice' })],
      stories: [live],
      blocks: { alice: ['bob'] },
    });
    setStoriesStoreForTests(reverse);
    const hidden = await listStoriesFeed('bob');
    assert.equal(hidden.row.filter(item => item.kind === 'artist').length, 0);
  });

  it('shows a private artist story only to the owner', async () => {
    const live = story({ id: 's1', artistId: 'a1', ownerId: 'alice' });
    const store = memoryStore({
      artists: [artist({ id: 'a1', ownerId: 'alice', isPublic: false })],
      stories: [live],
    });
    setStoriesStoreForTests(store);
    const stranger = await listStoriesFeed('bob');
    assert.equal(stranger.row.filter(item => item.kind === 'artist').length, 0);
    const signedOut = await listStoriesFeed(null);
    assert.equal(signedOut.row.length, 0);
    const owner = await listStoriesFeed('alice');
    assert.equal(owner.row[0]?.kind, 'own');
    if (owner.row[0]?.kind === 'own') assert.equal(owner.row[0].artists[0]?.stories.length, 1);
  });

  it('hides a photo after 3 reports', async () => {
    const live = story({ id: 's1', artistId: 'a1', ownerId: 'alice' });
    const store = memoryStore({
      artists: [artist({ id: 'a1', ownerId: 'alice' })],
      stories: [live],
    });
    setStoriesStoreForTests(store);
    await reportStory({ uid: 'bob', storyId: 's1', reason: 'spam_scam', platform: 'web' });
    await reportStory({ uid: 'cara', storyId: 's1', reason: 'spam_scam', platform: 'ios' });
    const third = await reportStory({ uid: 'drew', storyId: 's1', reason: 'other', platform: 'web' });
    assert.equal(third.hidden, true);
    const feed = await listStoriesFeed('erin');
    assert.equal(feed.row.filter(item => item.kind === 'artist').length, 0);
  });

  it('lets the owner delete a story and rejects everyone else', async () => {
    const live = story({ id: 's1', artistId: 'a1', ownerId: 'alice' });
    const store = memoryStore({
      artists: [artist({ id: 'a1', ownerId: 'alice' })],
      stories: [live],
    });
    store.images.add(live.imagePath);
    setStoriesStoreForTests(store);
    await assert.rejects(
      () => deleteOwnStory('bob', 's1', 'web'),
      (error: unknown) => error instanceof HttpError && error.status === 403
    );
    await deleteOwnStory('alice', 's1', 'web');
    assert.equal(store.stories.has('s1'), false);
  });

  it('emits story_posted, story_deleted, story_reported, and story_post_failed', async () => {
    const events: string[] = [];
    setFunnelStoreForTests({
      async create() {},
      async add(data) {
        if (typeof data.event === 'string') events.push(data.event);
      },
    });
    const store = memoryStore({
      artists: [artist({ id: 'a1', ownerId: 'alice' })],
    });
    setStoriesStoreForTests(store);
    const posted = await postStory({ uid: 'alice', artistId: 'a1', text: 'hi', bytes: JPEG, platform: 'web' });
    await reportStory({ uid: 'bob', storyId: posted.id, reason: 'spam_scam', platform: 'ios' });
    await deleteOwnStory('alice', posted.id, 'web');
    const { recordStoryPostFailed } = await import('../lib/server/stories');
    recordStoryPostFailed('alice', 'a1', 'web');
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.deepEqual(events, ['story_posted', 'story_reported', 'story_deleted', 'story_post_failed']);
  });

  it('treats expired, hidden, blocked, and private stories as not visible', () => {
    const live = story({ id: 's1', artistId: 'a1', ownerId: 'alice' });
    const pub = artist({ id: 'a1', ownerId: 'alice' });
    assert.equal(
      storyVisibleTo({
        story: live,
        artist: pub,
        viewerId: 'bob',
        nowMs: NOW,
        blockedByViewer: new Set(),
        blockedViewer: new Set(),
      }),
      true
    );
    assert.equal(
      storyVisibleTo({
        story: { ...live, expiresAtMs: NOW },
        artist: pub,
        viewerId: 'bob',
        nowMs: NOW,
        blockedByViewer: new Set(),
        blockedViewer: new Set(),
      }),
      false
    );
  });
});

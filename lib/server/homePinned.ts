import { FieldValue, Timestamp, type QueryDocumentSnapshot } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase/admin';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { playableAudioUrl, type AudioVersionRef } from '@/lib/songs/audioAvailability';
import { rankTopSongs } from '@/lib/liveChat/shared';
import type { PinnedSong } from '@/lib/server/liveChat';

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const PAGE = 500;
const PAGE_CAP = 40;

function textField(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function coverUrl(data: Record<string, unknown>): string | null {
  return (
    textField(data.coverPosterUrl) ||
    textField(data.albumCoverThumbnail) ||
    textField(data.albumCoverPath) ||
    null
  );
}

/**
 * Top 5 public songs by play events in the last 7 days.
 * Writes home/pinned. Does not touch production by itself; the cron
 * uses whichever Firebase Admin project the server is configured for.
 */
export async function writeHomePinned(now = Date.now()): Promise<{ songs: PinnedSong[]; plays: number }> {
  const db = getAdminDb();
  const start = Timestamp.fromMillis(now - WEEK_MS);
  const plays: { songId: string }[] = [];
  let cursor: QueryDocumentSnapshot | null = null;
  for (let page = 0; page < PAGE_CAP; page += 1) {
    let query = db
      .collection(COLLECTIONS.funnelEvents)
      .where('event', '==', 'play')
      .where('at', '>=', start)
      .orderBy('at', 'asc')
      .limit(PAGE);
    if (cursor) query = query.startAfter(cursor);
    const snap = await query.get();
    for (const doc of snap.docs) {
      const props = doc.get('props') as { songId?: unknown } | undefined;
      const songId = textField(props?.songId) || textField(doc.get('songId'));
      if (songId) plays.push({ songId });
    }
    if (snap.empty || snap.size < PAGE) break;
    cursor = snap.docs[snap.docs.length - 1] ?? null;
    if (!cursor) break;
  }

  const ranked = rankTopSongs(plays, 8);
  const songs: PinnedSong[] = [];
  for (const songId of ranked) {
    if (songs.length >= 5) break;
    const song = await db.collection(COLLECTIONS.songs).doc(songId).get();
    if (!song.exists) continue;
    if (song.get('isPublic') !== true || song.get('deletedAt') != null) continue;
    const versions = await db.collection(COLLECTIONS.songVersions).where('songId', '==', songId).limit(20).get();
    const audio = playableAudioUrl(
      versions.docs.map(doc => {
        const row: AudioVersionRef = {
          id: doc.id,
          audioURL: textField(doc.get('audioURL')) || null,
          audioExpired: doc.get('audioExpired') === true,
          isPrimary: doc.get('isPrimary') === true,
        };
        return row;
      })
    );
    const artistId = textField(song.get('artistId'));
    let artistName = textField(song.get('artistName'));
    if (!artistName && artistId) {
      const artist = await db.collection(COLLECTIONS.artists).doc(artistId).get();
      artistName = textField(artist.get('name'));
    }
    songs.push({
      songId,
      title: textField(song.get('title')) || 'Untitled',
      artistName: artistName || 'Artist',
      artistId,
      coverUrl: coverUrl(song.data() ?? {}),
      audioUrl: audio,
    });
  }

  await db.collection(COLLECTIONS.home).doc('pinned').set({
    songs,
    playCount: plays.length,
    windowStartMs: now - WEEK_MS,
    updatedAt: FieldValue.serverTimestamp(),
  });
  return { songs, plays: plays.length };
}

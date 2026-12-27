import type { StoryPhoto, StoryRowArtist, StoryRowItem } from '@/lib/stories/model';

export type ViewerArtist = {
  artistId: string;
  ownerId: string;
  name: string;
  photoUrl: string | null;
  stories: StoryPhoto[];
};

export type ViewerCursor = {
  artistIndex: number;
  photoIndex: number;
};

/** Oldest first. Start at the first unseen photo, or the first photo if all are seen. */
export function startPhotoIndex(stories: readonly StoryPhoto[]): number {
  const unseen = stories.findIndex(story => !story.seen);
  return unseen >= 0 ? unseen : 0;
}

export function flattenViewerArtists(row: readonly StoryRowItem[]): ViewerArtist[] {
  const artists: ViewerArtist[] = [];
  for (const item of row) {
    if (item.kind === 'own') {
      for (const artist of item.artists) {
        if (artist.stories.length > 0) artists.push(artist);
      }
    } else if (item.artist.stories.length > 0) {
      artists.push(item.artist);
    }
  }
  return artists;
}

export function openViewerAt(
  artists: readonly ViewerArtist[],
  artistId: string | 'own'
): ViewerCursor | null {
  if (artists.length === 0) return null;
  if (artistId === 'own') {
    return { artistIndex: 0, photoIndex: startPhotoIndex(artists[0].stories) };
  }
  const artistIndex = artists.findIndex(artist => artist.artistId === artistId);
  if (artistIndex < 0) return null;
  return { artistIndex, photoIndex: startPhotoIndex(artists[artistIndex].stories) };
}

export function nextPhoto(
  artists: readonly ViewerArtist[],
  cursor: ViewerCursor
): ViewerCursor | 'close' {
  const artist = artists[cursor.artistIndex];
  if (!artist) return 'close';
  if (cursor.photoIndex + 1 < artist.stories.length) {
    return { artistIndex: cursor.artistIndex, photoIndex: cursor.photoIndex + 1 };
  }
  if (cursor.artistIndex + 1 < artists.length) {
    const next = artists[cursor.artistIndex + 1];
    return { artistIndex: cursor.artistIndex + 1, photoIndex: startPhotoIndex(next.stories) };
  }
  return 'close';
}

export function previousPhoto(
  artists: readonly ViewerArtist[],
  cursor: ViewerCursor
): ViewerCursor {
  if (cursor.photoIndex > 0) {
    return { artistIndex: cursor.artistIndex, photoIndex: cursor.photoIndex - 1 };
  }
  if (cursor.artistIndex > 0) {
    const prev = artists[cursor.artistIndex - 1];
    return { artistIndex: cursor.artistIndex - 1, photoIndex: Math.max(0, prev.stories.length - 1) };
  }
  return cursor;
}

export function nextArtist(
  artists: readonly ViewerArtist[],
  cursor: ViewerCursor
): ViewerCursor | 'close' {
  if (cursor.artistIndex + 1 >= artists.length) return 'close';
  const next = artists[cursor.artistIndex + 1];
  return { artistIndex: cursor.artistIndex + 1, photoIndex: startPhotoIndex(next.stories) };
}

export function previousArtist(
  artists: readonly ViewerArtist[],
  cursor: ViewerCursor
): ViewerCursor {
  if (cursor.artistIndex <= 0) return cursor;
  const prev = artists[cursor.artistIndex - 1];
  return { artistIndex: cursor.artistIndex - 1, photoIndex: startPhotoIndex(prev.stories) };
}

export function markStoriesSeen(
  artists: readonly ViewerArtist[],
  storyIds: readonly string[]
): ViewerArtist[] {
  const seen = new Set(storyIds);
  return artists.map(artist => ({
    ...artist,
    stories: artist.stories.map(story => (seen.has(story.id) ? { ...story, seen: true } : story)),
  }));
}

export function ownPlaybackArtists(own: readonly StoryRowArtist[]): ViewerArtist[] {
  return [...own].filter(artist => artist.stories.length > 0);
}

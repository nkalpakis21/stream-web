import {
  STORY_OTHER_ARTIST_CAP,
  type StoryPhoto,
  type StoryRowArtist,
  type StoryRowItem,
} from '@/lib/stories/model';

function newestFirst(a: StoryRowArtist, b: StoryRowArtist): number {
  return b.newestPostedAtMs - a.newestPostedAtMs;
}

/** Unseen artists before seen ones. Newest first inside each of those groups. */
export function sortStoryArtists(artists: readonly StoryRowArtist[]): StoryRowArtist[] {
  const unseen = artists.filter(artist => artist.unseen).sort(newestFirst);
  const seen = artists.filter(artist => !artist.unseen).sort(newestFirst);
  return [...unseen, ...seen];
}

export function artistUnseen(stories: readonly StoryPhoto[]): boolean {
  return stories.some(story => !story.seen);
}

export function toRowArtist(input: {
  artistId: string;
  ownerId: string;
  name: string;
  photoUrl: string | null;
  stories: StoryPhoto[];
}): StoryRowArtist {
  const stories = [...input.stories].sort((a, b) => a.postedAtMs - b.postedAtMs);
  const newestPostedAtMs = stories.reduce((max, story) => Math.max(max, story.postedAtMs), 0);
  return {
    artistId: input.artistId,
    ownerId: input.ownerId,
    name: input.name,
    photoUrl: input.photoUrl,
    unseen: artistUnseen(stories),
    newestPostedAtMs,
    stories,
  };
}

/**
 * Your story (signed-in only), then followed artists with live stories,
 * then up to 10 other public artists. Unseen before seen, newest first.
 */
export function orderStoryRow(input: {
  signedIn: boolean;
  ownArtists: readonly StoryRowArtist[];
  followed: readonly StoryRowArtist[];
  others: readonly StoryRowArtist[];
}): StoryRowItem[] {
  const row: StoryRowItem[] = [];
  if (input.signedIn) {
    const own = [...input.ownArtists]
      .filter(artist => artist.stories.length > 0)
      .sort(newestFirst);
    row.push({
      kind: 'own',
      unseen: own.some(artist => artist.unseen),
      artists: own,
    });
  }
  for (const artist of sortStoryArtists(input.followed.filter(item => item.stories.length > 0))) {
    row.push({ kind: 'artist', group: 'followed', artist });
  }
  for (const artist of sortStoryArtists(input.others.filter(item => item.stories.length > 0)).slice(
    0,
    STORY_OTHER_ARTIST_CAP
  )) {
    row.push({ kind: 'artist', group: 'other', artist });
  }
  return row;
}

export function rowHasPublicStories(row: readonly StoryRowItem[]): boolean {
  return row.some(item => item.kind === 'artist' || item.artists.length > 0);
}

/** Active own story uses the posting artist. No story keeps the placeholder artist. */
export function ownStoryBubble(
  row: readonly StoryRowItem[],
  placeholder: { name: string; photoUrl: string | null } | null
): { name: string; photoUrl: string | null } {
  const own = row.find(item => item.kind === 'own');
  const poster = own && own.kind === 'own' ? own.artists[0] : null;
  if (poster) return { name: poster.name, photoUrl: poster.photoUrl };
  return { name: placeholder?.name ?? '', photoUrl: placeholder?.photoUrl ?? null };
}

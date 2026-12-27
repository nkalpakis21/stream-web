import { artistIsVisible } from '@/lib/artists/visibility';
import { storyIsLive, type StoryArtist, type StoryRecord } from '@/lib/stories/model';

export function blockedBetween(
  viewerId: string | null,
  ownerId: string,
  blockedByViewer: ReadonlySet<string>,
  blockedViewer: ReadonlySet<string>
): boolean {
  if (!viewerId || viewerId === ownerId) return false;
  return blockedByViewer.has(ownerId) || blockedViewer.has(ownerId);
}

export function storyVisibleTo(input: {
  story: StoryRecord;
  artist: StoryArtist | null;
  viewerId: string | null;
  nowMs: number;
  blockedByViewer: ReadonlySet<string>;
  blockedViewer: ReadonlySet<string>;
}): boolean {
  const { story, artist, viewerId, nowMs } = input;
  if (!storyIsLive(story, nowMs)) return false;
  if (!artist || artist.deleted) return false;
  if (artist.ownerId !== story.ownerId) return false;
  if (
    !artistIsVisible(
      { isPublic: artist.isPublic, deletedAt: artist.deleted ? true : null, ownerId: artist.ownerId },
      viewerId
    )
  ) {
    return false;
  }
  if (blockedBetween(viewerId, story.ownerId, input.blockedByViewer, input.blockedViewer)) {
    return false;
  }
  return true;
}

export function liveCountForArtist(
  stories: readonly StoryRecord[],
  artistId: string,
  nowMs: number
): number {
  return stories.filter(story => story.artistId === artistId && storyIsLive(story, nowMs)).length;
}

export const STORY_TTL_MS = 24 * 60 * 60 * 1000;
export const STORY_LIVE_CAP = 10;
export const STORY_TEXT_MAX = 150;
export const STORY_HIDE_AT = 3;
export const STORY_OTHER_ARTIST_CAP = 10;
export const STORY_PHOTO_MS = 5000;
export const STORY_IMAGE_MAX_BYTES = 4 * 1024 * 1024;

export type StoryStatus = 'live' | 'hidden' | 'deleted';

export type StoryRecord = {
  id: string;
  artistId: string;
  ownerId: string;
  imageUrl: string;
  imagePath: string;
  text: string;
  postedAtMs: number;
  expiresAtMs: number;
  status: StoryStatus;
  reportCount: number;
};

export type StoryArtist = {
  id: string;
  ownerId: string;
  name: string;
  photoUrl: string | null;
  isPublic: boolean;
  deleted: boolean;
};

export type StoryPhoto = {
  id: string;
  artistId: string;
  ownerId: string;
  imageUrl: string;
  text: string;
  postedAtMs: number;
  expiresAtMs: number;
  seen: boolean;
};

export type StoryRowArtist = {
  artistId: string;
  ownerId: string;
  name: string;
  photoUrl: string | null;
  unseen: boolean;
  newestPostedAtMs: number;
  stories: StoryPhoto[];
};

export type StoryRowItem =
  | {
      kind: 'own';
      unseen: boolean;
      artists: StoryRowArtist[];
    }
  | {
      kind: 'artist';
      group: 'followed' | 'other';
      artist: StoryRowArtist;
    };

export function storyIsLive(story: Pick<StoryRecord, 'status' | 'expiresAtMs'>, nowMs: number): boolean {
  return story.status === 'live' && story.expiresAtMs > nowMs;
}

export function storyAgeLabel(postedAtMs: number, nowMs: number): string {
  const delta = Math.max(0, nowMs - postedAtMs);
  if (delta < 60_000) return 'now';
  const minutes = Math.floor(delta / 60_000);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(delta / 3_600_000);
  if (hours < 24) return `${hours}h`;
  return `${Math.floor(hours / 24)}d`;
}

export function cleanStoryText(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.replace(/\s+/g, ' ').trim().slice(0, STORY_TEXT_MAX);
}

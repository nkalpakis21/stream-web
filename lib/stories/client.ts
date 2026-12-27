import { getFreshIdToken } from '@/lib/api/clientAuth';
import { webPlatformHeaders } from '@/lib/funnel/platform';
import type { StoryRowItem } from '@/lib/stories/model';

export type StoriesFeed = {
  enabled: boolean;
  row: StoryRowItem[];
  ownArtists: Array<{
    id: string;
    ownerId: string;
    name: string;
    photoUrl: string | null;
    isPublic: boolean;
    liveCount: number;
  }>;
  seenStoryIds: string[];
};

async function authHeaders(user: { getIdToken: (force?: boolean) => Promise<string> } | null) {
  const headers = webPlatformHeaders();
  if (user) headers.set('Authorization', `Bearer ${await getFreshIdToken(user)}`);
  return headers;
}

export async function fetchStoriesFeed(
  user: { getIdToken: (force?: boolean) => Promise<string> } | null
): Promise<StoriesFeed> {
  const response = await fetch('/api/stories', {
    cache: 'no-store',
    headers: await authHeaders(user),
  });
  const body = (await response.json()) as StoriesFeed;
  if (!response.ok) {
    return { enabled: false, row: [], ownArtists: [], seenStoryIds: [] };
  }
  return {
    enabled: body.enabled === true,
    row: Array.isArray(body.row) ? body.row : [],
    ownArtists: Array.isArray(body.ownArtists) ? body.ownArtists : [],
    seenStoryIds: Array.isArray(body.seenStoryIds) ? body.seenStoryIds : [],
  };
}

export async function postStoryRequest(
  user: { getIdToken: (force?: boolean) => Promise<string> },
  input: { artistId: string; file: Blob; text: string }
): Promise<void> {
  const form = new FormData();
  form.set('artistId', input.artistId);
  form.set('text', input.text);
  form.set('file', input.file, 'story.jpg');
  const headers = await authHeaders(user);
  const response = await fetch('/api/stories', { method: 'POST', headers, body: form });
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(body?.error || "Couldn't post your story.");
  }
}

export async function markStorySeenRequest(
  user: { getIdToken: (force?: boolean) => Promise<string> },
  storyId: string
): Promise<void> {
  await fetch(`/api/stories/${encodeURIComponent(storyId)}/seen`, {
    method: 'POST',
    headers: await authHeaders(user),
  });
}

export async function deleteStoryRequest(
  user: { getIdToken: (force?: boolean) => Promise<string> },
  storyId: string
): Promise<void> {
  const response = await fetch(`/api/stories/${encodeURIComponent(storyId)}`, {
    method: 'DELETE',
    headers: await authHeaders(user),
  });
  if (!response.ok) throw new Error('Could not delete that story.');
}

export async function reportStoryRequest(
  user: { getIdToken: (force?: boolean) => Promise<string> },
  storyId: string,
  reason: string,
  note?: string
): Promise<void> {
  const headers = await authHeaders(user);
  headers.set('Content-Type', 'application/json');
  const response = await fetch(`/api/stories/${encodeURIComponent(storyId)}/report`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ reason, note }),
  });
  if (!response.ok) throw new Error("Couldn't send that report. Try again.");
}

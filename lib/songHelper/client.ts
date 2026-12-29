import { webPlatformHeaders } from '@/lib/funnel/platform';

export type SongHelperVersionView = {
  id: string;
  number: number;
  prompt: string;
  style: string;
  lyrics: string;
  artistId: string | null;
  artistName: string | null;
  title: string | null;
  edited: boolean;
  shortened: boolean;
  used: boolean;
};

export type SongHelperMessageView = {
  id: string;
  role: 'user' | 'helper';
  text: string;
  versionId: string | null;
};

export type SongHelperSessionView = {
  id: string;
  artistId: string;
  currentVersionId: string | null;
  currentVersionNumber: number;
  sourceSongId: string | null;
  sourceSongTitle: string | null;
};

async function helperFetch<T>(
  path: string,
  token: string,
  init?: { method?: string; body?: unknown }
): Promise<T> {
  const response = await fetch(path, {
    method: init?.method ?? 'GET',
    headers: webPlatformHeaders({
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    }),
    body: init?.body ? JSON.stringify(init.body) : undefined,
  });
  const data = (await response.json().catch(() => ({}))) as T & { error?: string; capped?: boolean };
  if (!response.ok) {
    const error = new Error(data.error || 'Could not reach Song helper') as Error & {
      status?: number;
      capped?: boolean;
    };
    error.status = response.status;
    error.capped = data.capped === true || response.status === 429;
    throw error;
  }
  return data;
}

export function openSongHelperSession(
  token: string,
  body: { artistId: string; sessionId?: string; sourceSongId?: string }
) {
  return helperFetch<{
    session: SongHelperSessionView;
    messages: SongHelperMessageView[];
    versions: SongHelperVersionView[];
  }>('/api/song-helper/session', token, { method: 'POST', body });
}

export function sendSongHelperTurn(
  token: string,
  body: { sessionId: string; message: string; timeZoneOffsetMinutes: number }
) {
  return helperFetch<{
    reply: string;
    proposal: SongHelperVersionView | null;
    session: SongHelperSessionView;
    messages: SongHelperMessageView[];
    versions: SongHelperVersionView[];
    shortened?: boolean;
  }>('/api/song-helper/turn', token, { method: 'POST', body });
}

export function applySongHelperVersion(token: string, body: { sessionId: string; versionId: string }) {
  return helperFetch<{
    version: SongHelperVersionView;
    session: SongHelperSessionView;
    versions: SongHelperVersionView[];
  }>('/api/song-helper/use', token, { method: 'POST', body });
}

export function saveSongHelperEdit(
  token: string,
  body: {
    sessionId: string;
    prompt: string;
    style: string;
    lyrics: string;
    artistId: string;
    title: string;
  }
) {
  return helperFetch<{
    version: SongHelperVersionView;
    session: SongHelperSessionView;
    versions: SongHelperVersionView[];
  }>('/api/song-helper/edit', token, { method: 'POST', body });
}

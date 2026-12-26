import { getFreshIdToken } from '@/lib/api/clientAuth';
import { webPlatformHeaders } from '@/lib/funnel/platform';
import type { PodcastEpisode, PodcastSeries } from './model';

type TokenUser = { getIdToken: (forceRefresh?: boolean) => Promise<string> };

async function authHeaders(user: TokenUser): Promise<HeadersInit> {
  const token = await getFreshIdToken(user);
  return {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
    ...webPlatformHeaders(),
  };
}

export async function fetchPodcastDirectory(): Promise<{
  enabled: boolean;
  series: PodcastSeries[];
  episodes: PodcastEpisode[];
}> {
  const res = await fetch('/api/podcasts');
  const body = await res.json();
  if (!res.ok) throw new Error(body?.error || 'Could not load podcasts');
  return body;
}

export async function fetchPodcastStudio(user: TokenUser): Promise<{
  series: PodcastSeries[];
  episodes: PodcastEpisode[];
}> {
  const res = await fetch('/api/podcasts/studio', { headers: await authHeaders(user) });
  const body = await res.json();
  if (!res.ok) throw new Error(body?.error || 'Could not load studio');
  return body;
}

export async function createPodcastSeries(user: TokenUser, payload: Record<string, unknown>) {
  const res = await fetch('/api/podcasts/series', {
    method: 'POST',
    headers: await authHeaders(user),
    body: JSON.stringify(payload),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body?.error || 'Could not create series');
  return body.series as PodcastSeries;
}

export async function generatePodcastEpisode(user: TokenUser, payload: Record<string, unknown>) {
  const res = await fetch('/api/podcasts/episodes', {
    method: 'POST',
    headers: await authHeaders(user),
    body: JSON.stringify(payload),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body?.error || 'Could not generate episode');
  return body.episode as PodcastEpisode;
}

export async function retryPodcastEpisode(user: TokenUser, episodeId: string) {
  const res = await fetch(`/api/podcasts/episodes/${episodeId}/retry`, {
    method: 'POST',
    headers: await authHeaders(user),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body?.error || 'Could not retry episode');
  return body.episode as PodcastEpisode;
}

export async function deletePodcastEpisode(user: TokenUser, episodeId: string) {
  const res = await fetch(`/api/podcasts/episodes/${episodeId}`, {
    method: 'DELETE',
    headers: await authHeaders(user),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body?.error || 'Could not delete episode');
}

export async function deletePodcastSeries(user: TokenUser, seriesId: string) {
  const res = await fetch(`/api/podcasts/series/${seriesId}`, {
    method: 'DELETE',
    headers: await authHeaders(user),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body?.error || 'Could not delete series');
}

export function reportPodcastFunnel(
  event: 'podcast_play_started' | 'podcast_completed' | 'podcast_speed_changed',
  props: { episodeId: string; seriesId?: string; source?: string; rate?: number }
): void {
  void import('@/lib/firebase/config')
    .then(async ({ auth }) => {
      const user = auth.currentUser;
      if (!user) return;
      const token = await user.getIdToken();
      await fetch('/api/funnel', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          ...webPlatformHeaders(),
        },
        body: JSON.stringify({ event, ...props }),
        keepalive: true,
      });
    })
    .catch(() => undefined);
}

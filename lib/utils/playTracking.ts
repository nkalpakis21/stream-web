/**
 * One play is one PATCH /api/songs/{id} with
 * { playCount: "increment", source: "web", background }.
 * The player calls this once per start. The server rate-limits and
 * bumps playCount, playsBySource.web, and playsBackground when background is true.
 */

import { reportClientFunnelEvent } from '@/lib/analytics/reportFunnel';

export interface PlayIncrementBody {
  playCount: 'increment';
  source: 'web';
  background: boolean;
}

export function playIncrementBody(background: boolean): PlayIncrementBody {
  return { playCount: 'increment', source: 'web', background };
}

/** True when this tab is not the visible document. */
export function playRequestIsBackground(): boolean {
  return typeof document !== 'undefined' && document.visibilityState === 'hidden';
}

/**
 * Collapses a second claim of the same song and URL inside one gesture.
 * A different song, a later replay, or force still counts.
 */
export function createPlayCountGate(windowMs = 500) {
  let key: string | null = null;
  let at = 0;
  return {
    claim(songId: string, audioUrl: string, now: number, force = false): boolean {
      const next = `${songId}\0${audioUrl}`;
      if (!force && key === next && now - at < windowMs) return false;
      key = next;
      at = now;
      return true;
    },
    reset(): void {
      key = null;
      at = 0;
    },
  };
}

/**
 * Count one play. `skipFunnel` is for the song page, which reports its own play.
 */
export async function trackPlay(
  songId: string,
  options?: { skipFunnel?: boolean }
): Promise<void> {
  const id = songId.trim();
  if (!id) return;
  const background = playRequestIsBackground();
  try {
    if (!options?.skipFunnel) {
      try {
        reportClientFunnelEvent('play', { songId: id });
      } catch (error) {
        console.error('[funnel] play', error instanceof Error ? error.message : 'failed');
      }
    }
    const response = await fetch(`/api/songs/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      keepalive: true,
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(playIncrementBody(background)),
    });
    if (!response.ok) {
      console.error('Failed to track play:', await response.text());
    }
  } catch (error) {
    console.error('Error tracking play:', error);
  }
}

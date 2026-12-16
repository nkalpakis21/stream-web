/**
 * One play is one PATCH /api/songs/{id} with
 * { playCount: "increment", source: "web", background }.
 * The player calls this once per start. The server rate-limits and
 * bumps playCount, playsBySource.web, and playsBackground when background is true.
 */

import { reportClientFunnelEvent } from '@/lib/analytics/reportFunnel';
import { audioSrcMatches } from '@/lib/player/playAttempt';

export { audioSrcMatches, resolveAudioUrl } from '@/lib/player/playAttempt';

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
 * What `togglePlayPause` should arm. A blocked autoplay stays blocked across
 * a pause, then the manual play arms the current song again.
 */
export function armAfterToggle(input: {
  nextPlaying: boolean;
  ended: boolean;
  blocked: boolean;
  songId?: string;
  audioUrl?: string;
}): {
  ended: boolean;
  blocked: boolean;
  arm: { songId: string; audioUrl: string; force: boolean } | null;
} {
  if (!input.nextPlaying) {
    return { ended: input.ended, blocked: input.blocked, arm: null };
  }
  const songId = input.songId?.trim();
  if (!songId || !input.audioUrl) {
    return { ended: false, blocked: false, arm: null };
  }
  if (input.ended || input.blocked) {
    return {
      ended: false,
      blocked: false,
      arm: { songId, audioUrl: input.audioUrl, force: true },
    };
  }
  return { ended: false, blocked: false, arm: null };
}

/**
 * A blocked autoplay must not stick to the next song.
 * `start` is play() or land(). `credit` is a counted playing event.
 */
export function blockedAfter(event: 'start' | 'credit' | 'blocked'): boolean {
  return event === 'blocked';
}

/** Same loaded file, playing or paused, is not a new play. Ended replay uses force. */
export function shouldArmPlay(input: {
  songId: string | undefined;
  audioUrl: string;
  force?: boolean;
  isPlaying: boolean;
  currentSongId?: string;
  currentAudioUrl?: string;
}): boolean {
  const id = input.songId?.trim();
  if (!id || !input.audioUrl) return false;
  if (input.force) return true;
  const sameLoaded =
    input.currentSongId === id && input.currentAudioUrl === input.audioUrl;
  if (sameLoaded) return false;
  return true;
}

/** The song-page chip for the version that is already playing does nothing. */
export function shouldStartVersion(input: {
  isPlaying: boolean;
  currentSongId?: string;
  currentAudioUrl?: string;
  songId: string;
  audioUrl: string;
}): boolean {
  return !(
    input.isPlaying &&
    input.currentSongId === input.songId &&
    input.currentAudioUrl === input.audioUrl
  );
}

/**
 * A start is armed on play, queue advance, or replay-after-end.
 * The PATCH waits for the element's first `playing` event.
 * A failed load or a rejected play() drops the start and does not count.
 * Pause and resume fire `playing` with nothing armed, so they do not count.
 */
export function createAudiblePlayCounter(gate = createPlayCountGate()) {
  let pending: { songId: string; audioUrl: string; force: boolean } | null = null;

  function arm(songId: string | undefined, audioUrl: string, force = false) {
    const id = songId?.trim();
    if (!id || !audioUrl) {
      pending = null;
      return;
    }
    pending = { songId: id, audioUrl, force };
  }

  function drop() {
    pending = null;
  }

  return {
    arm,
    /**
     * First `playing` whose element src is the armed URL.
     * A stale event for the previous src leaves the new start armed.
     */
    playing(elementSrc: string, now = Date.now()): { songId: string; audioUrl: string } | null {
      if (!pending) return null;
      if (!audioSrcMatches(elementSrc, pending.audioUrl)) return null;
      const next = pending;
      pending = null;
      if (!gate.claim(next.songId, next.audioUrl, now, next.force)) return null;
      return { songId: next.songId, audioUrl: next.audioUrl };
    },
    /** Media error before `playing`. */
    fail(): boolean {
      drop();
      return false;
    },
    /** `play()` rejected. Autoplay never started. */
    block(): boolean {
      drop();
      return false;
    },
    reset() {
      drop();
      gate.reset();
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

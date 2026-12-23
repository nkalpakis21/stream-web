/**
 * The listen player registers its element so a click can call play()
 * in the same turn. Waiting on a network read drops the user gesture.
 */

import { audioSrcMatches, isPlayAbortError } from '@/lib/player/playAttempt';

let boundAudio: HTMLAudioElement | null = null;
let boundPause: (() => void) | null = null;

export function bindPlayerAudio(audio: HTMLAudioElement | null): void {
  boundAudio = audio;
}

/** The song-page scrubber reads duration from the same element the listen player owns. */
export function playerAudioElement(): HTMLAudioElement | null {
  return boundAudio;
}

/** The provider registers this so a preview can stop the mini-player in the same click. */
export function bindPlayerPause(pause: (() => void) | null): void {
  boundPause = pause;
}

export function pausePlayerAudio(): void {
  boundAudio?.pause();
  boundPause?.();
}

export function startPlayerAudio(url: string): Promise<void> {
  const audio = boundAudio;
  if (!audio || !url) return Promise.resolve();
  try {
    const current = audio.getAttribute('src') || '';
    if (!audioSrcMatches(current, url)) audio.src = url;
    const pending = audio.play();
    if (pending && typeof pending.then === 'function') {
      return pending.then(
        () => undefined,
        (error: unknown) => {
          if (isPlayAbortError(error)) return;
          return Promise.reject(error);
        }
      );
    }
    return Promise.resolve();
  } catch (error) {
    if (isPlayAbortError(error)) return Promise.resolve();
    return Promise.reject(error);
  }
}

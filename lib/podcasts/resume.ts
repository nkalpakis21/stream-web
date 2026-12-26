import { PODCAST_RESUME_MIN_SEC, resumeStorageKey } from './model';

export function readPodcastResume(episodeId: string): number | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(resumeStorageKey(episodeId));
    if (!raw) return null;
    const value = Number(raw);
    if (!Number.isFinite(value) || value < PODCAST_RESUME_MIN_SEC) return null;
    return value;
  } catch {
    return null;
  }
}

export function writePodcastResume(episodeId: string, positionSec: number, durationSec: number): void {
  if (typeof window === 'undefined') return;
  try {
    if (
      !Number.isFinite(positionSec) ||
      positionSec < PODCAST_RESUME_MIN_SEC ||
      (durationSec > 0 && positionSec >= durationSec - 2)
    ) {
      window.localStorage.removeItem(resumeStorageKey(episodeId));
      return;
    }
    window.localStorage.setItem(resumeStorageKey(episodeId), String(Math.floor(positionSec)));
  } catch {
    // Private mode can throw.
  }
}

export function clearPodcastResume(episodeId: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(resumeStorageKey(episodeId));
  } catch {
    // ignore
  }
}

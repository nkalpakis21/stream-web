/** play() rejected because a newer load replaced this one. That is not a block. */
export function isPlayAbortError(error: unknown): boolean {
  return Boolean(error) && typeof error === 'object' && (error as { name?: string }).name === 'AbortError';
}

/** Src the `playing` event belongs to. currentSrc wins once the browser resolves it. */
export function playingElementSrc(audio: { currentSrc?: string; src?: string }): string {
  const current = audio.currentSrc?.trim();
  if (current) return current;
  return audio.src?.trim() || '';
}

/**
 * One play() attempt. AbortError is ignored so it cannot drop a newer armed start.
 * Any other rejection while the element is still paused is a blocked autoplay.
 */
export function observePlayResult(
  audio: { paused: boolean; play: () => Promise<void> | void },
  onBlocked: () => void,
  onError?: (error: unknown) => void
): void {
  let pending: Promise<void> | void;
  try {
    pending = audio.play();
  } catch (error) {
    if (isPlayAbortError(error)) return;
    onError?.(error);
    if (audio.paused) onBlocked();
    return;
  }
  if (!pending || typeof pending.then !== 'function') return;
  void pending.then(
    () => undefined,
    (error: unknown) => {
      if (isPlayAbortError(error)) return;
      onError?.(error);
      if (audio.paused) onBlocked();
    }
  );
}

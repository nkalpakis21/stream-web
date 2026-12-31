/**
 * Keep text within max characters without cutting mid-word when a boundary exists.
 * A string that already fits is returned unchanged.
 */
export function trimToBoundary(text: string, max: number): string {
  if (max <= 0) return '';
  if (text.length <= max) return text;

  const window = text.slice(0, max);
  const sentenceEnd = lastSentenceEnd(window);
  let cut = sentenceEnd >= 0 ? window.slice(0, sentenceEnd + 1) : '';
  if (!cut) {
    const next = text[max];
    if (next == null || /\s/.test(next) || /\s/.test(window[window.length - 1] ?? '')) {
      cut = window;
    } else {
      const boundary = lastWordBoundary(window);
      cut = boundary > 0 ? window.slice(0, boundary) : window;
    }
  }
  return cut.replace(/[\s.,;:!?…'"“”‘’)\]}]+$/u, '');
}

function lastSentenceEnd(window: string): number {
  let last = -1;
  for (let i = 0; i < window.length; i += 1) {
    const char = window[i];
    if (char !== '.' && char !== '!' && char !== '?') continue;
    const next = window[i + 1];
    if (next == null || /\s/.test(next)) last = i;
  }
  return last;
}

function lastWordBoundary(window: string): number {
  for (let i = window.length - 1; i >= 0; i -= 1) {
    if (/\s/.test(window[i] ?? '')) return i;
  }
  return -1;
}

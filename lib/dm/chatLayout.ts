/**
 * /chat panes. Tailwind `lg` is 1024px.
 * Below that, the list or the open thread, never both.
 * At `lg` and up, the list and the thread stay side by side.
 */
export function chatListPaneClass(threadOpen: boolean): string {
  return threadOpen ? 'hidden lg:flex' : 'flex';
}

export function chatThreadPaneClass(threadOpen: boolean): string {
  return threadOpen ? 'flex' : 'hidden lg:flex';
}

/**
 * How much of the layout viewport the keyboard covers.
 * Zero when the layout height already shrank with the keyboard.
 */
export function keyboardCoveredPx(layoutHeight: number, visibleBottom: number): number {
  if (!Number.isFinite(layoutHeight) || !Number.isFinite(visibleBottom)) return 0;
  return Math.max(0, Math.round(layoutHeight - visibleBottom));
}

/** The open thread stops above the taller of the keyboard and the listen chrome. */
export function chatBottomObstruction(keyboardPx: number, chromePx: number): number {
  const keyboard = Number.isFinite(keyboardPx) && keyboardPx > 0 ? keyboardPx : 0;
  const chrome = Number.isFinite(chromePx) && chromePx > 0 ? chromePx : 0;
  return Math.max(keyboard, chrome);
}

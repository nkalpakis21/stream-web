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
 * `visibleBottom` is visualViewport.height + visualViewport.offsetTop.
 */
export function keyboardCoveredPx(layoutHeight: number, visibleBottom: number): number {
  if (!Number.isFinite(layoutHeight) || !Number.isFinite(visibleBottom)) return 0;
  return Math.max(0, Math.round(layoutHeight - visibleBottom));
}

/**
 * Same rule as `.chat-thread-frame` height: `max(--chat-keyboard, --chat-chrome)`.
 * The stylesheet is the one that paints it.
 */
export function chatBottomObstruction(keyboardPx: number, chromePx: number): number {
  const keyboard = Number.isFinite(keyboardPx) && keyboardPx > 0 ? keyboardPx : 0;
  const chrome = Number.isFinite(chromePx) && chromePx > 0 ? chromePx : 0;
  return Math.max(keyboard, chrome);
}

/** Pinch zoom is not a keyboard. `null` means leave the current inset alone. */
export function readKeyboardViewport(input: {
  scale: number;
  layoutHeight: number;
  visualHeight: number;
  offsetTop: number;
}): { keyboardPx: number; viewportTopPx: number } | null {
  if (input.scale !== 1) return null;
  const offsetTop = Number.isFinite(input.offsetTop) ? Math.max(0, Math.round(input.offsetTop)) : 0;
  const visualHeight = Number.isFinite(input.visualHeight) ? input.visualHeight : 0;
  return {
    keyboardPx: keyboardCoveredPx(input.layoutHeight, visualHeight + offsetTop),
    viewportTopPx: offsetTop,
  };
}

export const MESSAGE_LIST_BOTTOM_SLACK = 40;

export function messageListNearBottom(
  list: { scrollTop: number; scrollHeight: number; clientHeight: number },
  slack = MESSAGE_LIST_BOTTOM_SLACK
): boolean {
  if (![list.scrollTop, list.scrollHeight, list.clientHeight].every(Number.isFinite)) return false;
  return list.scrollHeight - list.scrollTop - list.clientHeight <= slack;
}

/** Browsers clamp scrollTop to scrollHeight - clientHeight, which shows the latest message. */
export function pinMessageList(list: { scrollTop: number; scrollHeight: number }): void {
  list.scrollTop = list.scrollHeight;
}

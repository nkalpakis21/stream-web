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

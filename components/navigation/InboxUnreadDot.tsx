/**
 * Unread mark from iOS `InboxEntry`.
 * A 6px #FF4D6A dot with a 2px #0A0A10 ring. No count.
 * The painted box is 10px so the ring sits outside the 6px fill.
 */

export function InboxUnreadDot({
  unread,
  corner = false,
}: {
  unread: boolean;
  /** Top-right of a relative parent, matching the inbox icon. */
  corner?: boolean;
}) {
  if (!unread) return null;
  return (
    <span
      data-inbox-dot=""
      aria-hidden="true"
      style={{
        display: 'block',
        width: 10,
        height: 10,
        borderRadius: 5,
        boxSizing: 'border-box',
        background: '#FF4D6A',
        border: '2px solid #0A0A10',
        flexShrink: 0,
        ...(corner ? { position: 'absolute' as const, top: -2, right: -2, zIndex: 10 } : {}),
      }}
    />
  );
}

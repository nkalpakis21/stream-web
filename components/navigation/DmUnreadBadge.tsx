'use client';

import { formatUnreadBadge } from '@/lib/dm/safety';

/** Count of unread DM threads. Hidden at zero. Streamstar purple, white text. */
export function DmUnreadBadge({ count }: { count: number }) {
  const label = formatUnreadBadge(count);
  if (!label) return null;
  return (
    <span
      data-dm-unread-badge=""
      aria-hidden="true"
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        minWidth: 16,
        height: 16,
        padding: '0 4px',
        borderRadius: 8,
        background: '#6D5CFF',
        color: '#FFFFFF',
        fontSize: 10,
        fontWeight: 700,
        lineHeight: '12px',
        marginLeft: 4,
        flexShrink: 0,
      }}
    >
      {label}
    </span>
  );
}

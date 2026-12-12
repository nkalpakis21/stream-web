'use client';

import { formatUnreadBadge } from '@/lib/dm/safety';

export function DmUnreadBadge({ count }: { count: number }) {
  const label = formatUnreadBadge(count);
  if (!label) return null;
  return (
    <span
      data-dm-unread-badge=""
      aria-hidden="true"
      className="inline-flex items-center justify-center font-semibold"
      style={{
        minWidth: 18,
        height: 18,
        padding: '0 4px',
        borderRadius: 999,
        background: 'var(--accent)',
        color: 'var(--accent-ink)',
        fontSize: 10,
        lineHeight: '18px',
      }}
    >
      {label}
    </span>
  );
}

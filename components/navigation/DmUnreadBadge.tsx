'use client';

import { InboxUnreadDot } from './InboxUnreadDot';

/** Nav unread mark. A 6px dot, no count. */
export function DmUnreadBadge({ count }: { count: number }) {
  return <InboxUnreadDot unread={count > 0} />;
}

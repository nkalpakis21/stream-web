/**
 * Badge counts for push payloads and GET /api/notifications/badge.
 *
 * Activity is a Firestore count() of unread notices for the recipient.
 * DM unread cannot be a count() filter: readBy has no "does not contain".
 * A direct thread counts as unread when its newest live message leaves the
 * recipient out of readBy. The scan stops at the inbox cap (50).
 */

import { COLLECTIONS } from '@/lib/firebase/collections';
import { getAdminDb } from '@/lib/firebase/admin';
import {
  DM_INBOX_CAP,
  badgeTotal,
  isLatestDmUnread,
} from '@/lib/server/notificationModel';

export async function countUnreadActivity(uid: string): Promise<number> {
  const snap = await getAdminDb()
    .collection(COLLECTIONS.notifications)
    .where('userId', '==', uid)
    .where('read', '==', false)
    .where('deletedAt', '==', null)
    .count()
    .get();
  return snap.data().count;
}

export async function countUnreadDmConversations(uid: string): Promise<number> {
  const db = getAdminDb();
  const threads = await db
    .collection(COLLECTIONS.conversations)
    .where('participants', 'array-contains', uid)
    .limit(DM_INBOX_CAP)
    .get();
  let unread = 0;
  await Promise.all(
    threads.docs.map(async (thread) => {
      if (thread.get('type') !== 'direct') return;
      if (thread.get('lastMessageAt') == null) return;
      const latest = await db
        .collection(COLLECTIONS.messages)
        .where('conversationId', '==', thread.id)
        .where('deletedAt', '==', null)
        .orderBy('createdAt', 'desc')
        .limit(1)
        .get();
      const message = latest.docs[0];
      if (!message) return;
      if (isLatestDmUnread({ readBy: message.get('readBy'), deletedAt: message.get('deletedAt') }, uid)) {
        unread += 1;
      }
    })
  );
  return unread;
}

export async function countBadge(uid: string): Promise<{ dms: number; activity: number; total: number }> {
  const [dms, activity] = await Promise.all([
    countUnreadDmConversations(uid),
    countUnreadActivity(uid),
  ]);
  return badgeTotal(dms, activity);
}

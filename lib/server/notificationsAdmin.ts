import { Timestamp } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase/admin';
import { COLLECTIONS } from '@/lib/firebase/collections';
import type { NotificationDocument } from '@/types/firestore';

export async function adminCreateSongReadyNotification(params: {
  userId: string;
  songId: string;
  generationId: string;
}): Promise<NotificationDocument | null> {
  const { userId, songId, generationId } = params;
  const db = getAdminDb();
  const existing = await db
    .collection(COLLECTIONS.notifications)
    .where('userId', '==', userId)
    .where('songId', '==', songId)
    .where('generationId', '==', generationId)
    .get();
  if (!existing.empty) {
    return existing.docs[0].data() as NotificationDocument;
  }

  const notificationRef = db.collection(COLLECTIONS.notifications).doc();
  const notification = {
    id: notificationRef.id,
    userId,
    songId,
    generationId,
    type: 'song_ready',
    read: false,
    createdAt: Timestamp.now(),
    deletedAt: null,
  };
  await notificationRef.set(notification);
  return notification as unknown as NotificationDocument;
}

/**
 * Notification Service
 *
 * Lightweight in-app notifications backed by Firestore.
 * Creates are server-owned (Admin SDK). The client reads its own inbox
 * and marks a notice read.
 */

import {
  collection,
  doc,
  getDocs,
  query,
  where,
  orderBy,
  updateDoc,
} from 'firebase/firestore';
import { db } from '@/lib/firebase/config';
import {
  COLLECTIONS,
  getNotificationPath,
} from '@/lib/firebase/collections';
import type { NotificationDocument } from '@/types/firestore';

/**
 * Unread notices for a user, newest `createdAt` first.
 * Like groups bump `createdAt` when a new person likes, so this order is
 * enough. Do not sort by `updatedAt`; song-ready notices do not have it.
 */
export async function getUnreadNotifications(
  userId: string
): Promise<NotificationDocument[]> {
  try {
    const q = query(
      collection(db, COLLECTIONS.notifications),
      where('userId', '==', userId),
      where('read', '==', false),
      orderBy('createdAt', 'desc')
    );

    const snapshot = await getDocs(q);
    // Handle both null and undefined (for older documents without deletedAt field)
    return snapshot.docs
      .map(doc => doc.data() as NotificationDocument)
      .filter(notif => !notif.deletedAt);
  } catch (error: any) {
    // Fallback if composite index doesn't exist
    if (error?.code === 'failed-precondition' || error?.message?.includes('index')) {
      console.warn('[getUnreadNotifications] Composite index missing, using fallback');
      
      // Fallback query without orderBy
      const fallbackQuery = query(
        collection(db, COLLECTIONS.notifications),
        where('userId', '==', userId),
        where('read', '==', false)
      );
      
      const snapshot = await getDocs(fallbackQuery);
      const notifications = snapshot.docs
        .map(doc => doc.data() as NotificationDocument)
        .filter(notif => !notif.deletedAt);
      
      // Sort in memory by createdAt descending
      return notifications.sort((a, b) => 
        b.createdAt.toMillis() - a.createdAt.toMillis()
      );
    }
    throw error;
  }
}

/**
 * Mark a notification as read.
 */
export async function markNotificationRead(
  notificationId: string
): Promise<void> {
  try {
    const ref = doc(db, getNotificationPath(notificationId));
    await updateDoc(ref, { read: true });
  } catch (error: any) {
    console.error('[markNotificationRead] Failed to mark notification as read:', {
      notificationId,
      error: error?.message,
      code: error?.code,
    });
    throw error;
  }
}

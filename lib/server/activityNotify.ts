/**
 * Activity notices in `notifications`, written with the Admin SDK.
 * Follows and comments are still created by the client. These functions
 * verify that document belongs to the caller, then write the notice.
 * Likes are not stored anywhere yet. notifyLike checks `likes` and returns
 * 404 when the like is not there. It does not create a like.
 * A user is never notified about their own action. Push is best-effort and
 * does not run when the preference is off or the 15-minute cap is live.
 */

import { Timestamp } from 'firebase-admin/firestore';
import { HttpError } from '@/lib/api/requireAuth';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { getAdminDb } from '@/lib/firebase/admin';
import { deliverUserPush } from '@/lib/server/pushDelivery';
import {
  commentNoticeId,
  followNoticeId,
  isSafeId,
  likeNoticeId,
  nextLikeFields,
  shouldNotify,
} from '@/lib/server/notificationModel';

type NotifyResult = { notified: boolean };

function requireId(value: string, label: string): string {
  if (!isSafeId(value)) throw new HttpError(400, `Invalid ${label}`);
  return value;
}

function deleted(value: unknown): boolean {
  return value != null;
}

/**
 * Create the notice once. A doc that already exists, read or not, is a retry:
 * leave it alone and do not push.
 */
async function createNoticeOnce(id: string, fields: Record<string, unknown>): Promise<boolean> {
  const db = getAdminDb();
  const ref = db.collection(COLLECTIONS.notifications).doc(id);
  return db.runTransaction(async (tx) => {
    const existing = await tx.get(ref);
    if (existing.exists) return false;
    const now = Timestamp.now();
    tx.set(ref, {
      ...fields,
      id,
      read: false,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    });
    return true;
  });
}

export async function notifyFollow(callerUid: string, followId: string): Promise<NotifyResult> {
  const uid = requireId(callerUid, 'user');
  const id = requireId(followId, 'followId');
  const db = getAdminDb();
  const follow = await db.collection(COLLECTIONS.follows).doc(id).get();
  if (!follow.exists) throw new HttpError(404, 'Follow not found');
  if (follow.get('followerId') !== uid) throw new HttpError(403, 'Forbidden');

  const artistId = follow.get('artistId');
  if (typeof artistId !== 'string' || !isSafeId(artistId)) {
    throw new HttpError(404, 'Artist not found');
  }
  const artistSnap = await db.collection(COLLECTIONS.artists).doc(artistId).get();
  if (!artistSnap.exists || deleted(artistSnap.get('deletedAt'))) {
    throw new HttpError(404, 'Artist not found');
  }
  const ownerId = artistSnap.get('ownerId');
  if (typeof ownerId !== 'string' || !isSafeId(ownerId)) {
    throw new HttpError(404, 'Artist not found');
  }
  if (!shouldNotify(uid, ownerId)) return { notified: false };

  const noticeId = followNoticeId(id);
  const created = await createNoticeOnce(noticeId, {
    userId: ownerId,
    type: 'follow',
    actorUids: [uid],
    actorCount: 1,
    profileUid: uid,
  });
  if (!created) return { notified: false };
  await deliverUserPush({
    uid: ownerId,
    kind: 'follow',
    title: 'New follower',
    body: 'Someone followed you',
    data: { type: 'follow', notificationId: noticeId, profileUid: uid },
  });
  return { notified: true };
}

export async function notifyLike(callerUid: string, songId: string): Promise<NotifyResult> {
  const uid = requireId(callerUid, 'user');
  const song = requireId(songId, 'songId');
  const db = getAdminDb();
  const direct = await db.collection(COLLECTIONS.likes).doc(`${uid}_${song}`).get();
  let likeUser = direct.exists ? direct.get('userId') : undefined;
  let likeSong = direct.exists ? direct.get('songId') : undefined;
  if (!direct.exists) {
    const found = await db
      .collection(COLLECTIONS.likes)
      .where('userId', '==', uid)
      .where('songId', '==', song)
      .limit(1)
      .get();
    if (found.empty) throw new HttpError(404, 'Like not found');
    likeUser = found.docs[0]?.get('userId');
    likeSong = found.docs[0]?.get('songId');
  }
  if (likeUser != null && likeUser !== uid) throw new HttpError(403, 'That like is not yours');
  if (likeSong != null && likeSong !== song) throw new HttpError(404, 'Like not found');

  const songSnap = await db.collection(COLLECTIONS.songs).doc(song).get();
  if (!songSnap.exists || deleted(songSnap.get('deletedAt'))) {
    throw new HttpError(404, 'Song not found');
  }
  const ownerId = songSnap.get('ownerId');
  if (typeof ownerId !== 'string' || !isSafeId(ownerId)) {
    throw new HttpError(404, 'Song not found');
  }
  if (!shouldNotify(uid, ownerId)) return { notified: false };

  const ref = db.collection(COLLECTIONS.notifications).doc(likeNoticeId(ownerId, song));
  const actorCount = await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const current = snap.exists ? (snap.data() as Record<string, unknown>) : null;
    const now = Timestamp.now();
    const next = nextLikeFields({
      id: ref.id,
      recipientUid: ownerId,
      songId: song,
      actorUid: uid,
      current,
      nowMs: now.toMillis(),
    });
    const createdAt =
      current && next.createdAtMs !== now.toMillis() ? (current.createdAt ?? now) : now;
    tx.set(ref, {
      ...next.fields,
      createdAt,
      updatedAt: now,
    });
    return typeof next.fields.actorCount === 'number' ? next.fields.actorCount : 1;
  });
  const body = actorCount > 1 ? `${actorCount} people liked your song` : 'Someone liked your song';
  await deliverUserPush({
    uid: ownerId,
    kind: 'like',
    title: 'New like',
    body,
    data: { type: 'like', notificationId: ref.id, songId: song },
  });
  return { notified: true };
}

async function recipientForTarget(
  targetType: unknown,
  targetId: unknown
): Promise<string | null> {
  if (typeof targetId !== 'string' || !isSafeId(targetId)) return null;
  const db = getAdminDb();
  if (targetType === 'song') {
    const song = await db.collection(COLLECTIONS.songs).doc(targetId).get();
    if (!song.exists || deleted(song.get('deletedAt'))) return null;
    const ownerId = song.get('ownerId');
    return typeof ownerId === 'string' && isSafeId(ownerId) ? ownerId : null;
  }
  if (targetType === 'artist') {
    const artist = await db.collection(COLLECTIONS.artists).doc(targetId).get();
    if (!artist.exists || deleted(artist.get('deletedAt'))) return null;
    const ownerId = artist.get('ownerId');
    return typeof ownerId === 'string' && isSafeId(ownerId) ? ownerId : null;
  }
  return null;
}

/**
 * One notice per comment, id `comment_{commentId}`. The recipient is the
 * target owner, or the parent author when the commenter owns the target.
 * A retry finds that doc and does not write or push again.
 */
export async function notifyComment(callerUid: string, commentId: string): Promise<NotifyResult> {
  const uid = requireId(callerUid, 'user');
  const id = requireId(commentId, 'commentId');
  const db = getAdminDb();
  const snap = await db.collection(COLLECTIONS.comments).doc(id).get();
  if (!snap.exists || deleted(snap.get('deletedAt')) || snap.get('deleted') === true) {
    throw new HttpError(404, 'Comment not found');
  }
  if (snap.get('authorId') !== uid) throw new HttpError(403, 'Forbidden');

  const ownerId = await recipientForTarget(snap.get('targetType'), snap.get('targetId'));
  let recipient = ownerId && shouldNotify(uid, ownerId) ? ownerId : null;
  if (!recipient) {
    const parentId = snap.get('parentCommentId');
    if (typeof parentId === 'string' && isSafeId(parentId)) {
      const parent = await db.collection(COLLECTIONS.comments).doc(parentId).get();
      const authorId = parent.get('authorId');
      if (
        parent.exists &&
        !deleted(parent.get('deletedAt')) &&
        parent.get('deleted') !== true &&
        typeof authorId === 'string' &&
        isSafeId(authorId) &&
        shouldNotify(uid, authorId)
      ) {
        recipient = authorId;
      }
    }
  }
  if (!recipient) return { notified: false };

  const songId = snap.get('targetType') === 'song' ? snap.get('targetId') : undefined;
  const song = typeof songId === 'string' && isSafeId(songId) ? songId : undefined;
  const noticeId = commentNoticeId(id);
  const created = await createNoticeOnce(noticeId, {
    userId: recipient,
    type: 'comment',
    actorUids: [uid],
    actorCount: 1,
    ...(song ? { songId: song } : {}),
    commentId: id,
  });
  if (!created) return { notified: false };
  await deliverUserPush({
    uid: recipient,
    kind: 'comment',
    title: 'New comment',
    body: song ? 'Someone commented on your song' : 'Someone commented',
    data: {
      type: 'comment',
      notificationId: noticeId,
      ...(song ? { songId: song } : {}),
      commentId: id,
    },
  });
  return { notified: true };
}

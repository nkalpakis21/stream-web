import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { HttpError } from '@/lib/api/requireAuth';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { getAdminAuth, getAdminDb } from '@/lib/firebase/admin';
import { isAdminUid } from '@/lib/server/adminUids';
import { isSafeId } from '@/lib/server/notificationModel';
import {
  decideLike,
  decideRemove,
  decideReport,
  decideSend,
  hiddenAuthorIds,
  type LiveChatMessage,
} from '@/lib/liveChat/decide';
import {
  cleanSenderField,
  formatLiveChatHandle,
  liveChatSenderLabel,
} from '@/lib/liveChat/shared';

const NOTE_MAX = 500;

function httpsUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const url = value.trim();
  if (!url.startsWith('https://')) return null;
  return url;
}

function numberField(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function textField(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function millisOf(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (!value || typeof value !== 'object') return 0;
  const record = value as { toMillis?: () => number };
  if (typeof record.toMillis === 'function') return record.toMillis();
  return 0;
}

function messageFrom(
  id: string,
  data: Record<string, unknown> | undefined
): LiveChatMessage | null {
  if (!data) return null;
  return {
    id,
    authorId: textField(data.authorId),
    authorName: textField(data.authorName) || 'Listener',
    senderName: cleanSenderField(data.senderName),
    senderHandle: formatLiveChatHandle(cleanSenderField(data.senderHandle)),
    authorPhotoUrl: httpsUrl(data.authorPhotoUrl),
    text: textField(data.text),
    createdAtMs: millisOf(data.createdAt),
    replyToId: textField(data.replyToId) || null,
    replyToName: textField(data.replyToName) || null,
    replyToText: textField(data.replyToText) || null,
    likeCount: numberField(data.likeCount),
    reportCount: numberField(data.reportCount),
    hidden: data.hidden === true,
    removedReason: data.removedReason === 'reports' || data.removedReason === 'admin' ? data.removedReason : null,
  };
}

function throwDecision(decision: { ok: false; status: number; error: string }): never {
  throw new HttpError(decision.status, decision.error);
}

function uidList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((id): id is string => typeof id === 'string' && id.length > 0);
}

async function authPublicFace(uid: string): Promise<{ displayName: string | null; photoURL: string | null }> {
  try {
    const record = await getAdminAuth().getUser(uid);
    return {
      displayName: cleanSenderField(record.displayName),
      photoURL: httpsUrl(record.photoURL),
    };
  } catch {
    return { displayName: null, photoURL: null };
  }
}

async function authorFace(uid: string): Promise<{
  name: string;
  senderName: string | null;
  senderHandle: string | null;
  photoURL: string | null;
}> {
  const snap = await getAdminDb().collection(COLLECTIONS.users).doc(uid).get();
  const profileName = cleanSenderField(snap.get('displayName'));
  const profilePhoto = httpsUrl(snap.get('photoURL'));
  // Mobile sign-in stores the person's name and photo on Firebase Auth.
  // The public user doc is often created later with only terms fields.
  const auth =
    profileName && profilePhoto ? { displayName: null, photoURL: null } : await authPublicFace(uid);
  const senderName = profileName || auth.displayName;
  const senderHandle = formatLiveChatHandle(
    cleanSenderField(snap.get('username') ?? snap.get('handle'))
  );
  return {
    name: liveChatSenderLabel({ displayName: senderName, handle: senderHandle }),
    senderName,
    senderHandle,
    photoURL: profilePhoto || auth.photoURL,
  };
}

/** Public sender faces for live chat. Display name, then Auth name, then handle. */
export async function liveChatAuthorFaces(
  uids: readonly string[]
): Promise<Record<string, { displayName: string | null; handle: string | null; photoURL: string | null }>> {
  const authors: Record<string, { displayName: string | null; handle: string | null; photoURL: string | null }> = {};
  await Promise.all(
    uids.map(async uid => {
      const face = await authorFace(uid);
      authors[uid] = { displayName: face.senderName, handle: face.senderHandle, photoURL: face.photoURL };
    })
  );
  return authors;
}

export async function sendLiveChatMessage(
  uid: string,
  text: string,
  replyToId: string | null,
  now = Date.now()
): Promise<LiveChatMessage> {
  if (replyToId && !isSafeId(replyToId)) throw new HttpError(400, 'could_not_send');
  const db = getAdminDb();
  const face = await authorFace(uid);
  const rateRef = db.collection(COLLECTIONS.liveChatRate).doc(uid);
  const messageRef = db.collection(COLLECTIONS.liveChatMessages).doc();

  const created = await db.runTransaction(async tx => {
    const rateSnap = await tx.get(rateRef);
    const stamps = Array.isArray(rateSnap.get('stamps'))
      ? rateSnap.get('stamps').filter((stamp: unknown) => typeof stamp === 'number')
      : [];
    let reply: LiveChatMessage | null = null;
    if (replyToId) {
      const replySnap = await tx.get(db.collection(COLLECTIONS.liveChatMessages).doc(replyToId));
      reply = messageFrom(replyToId, replySnap.data());
    }
    const decision = decideSend({
      text,
      now,
      stamps,
      reply,
      replyRequested: Boolean(replyToId),
    });
    if (!decision.ok) throwDecision(decision);
    const record = {
      authorId: uid,
      authorName: face.name,
      senderName: face.senderName,
      senderHandle: face.senderHandle,
      authorPhotoUrl: face.photoURL,
      text: decision.text,
      createdAt: FieldValue.serverTimestamp(),
      replyToId: decision.replyToId,
      replyToName: decision.replyToName,
      replyToText: decision.replyToText,
      likeCount: 0,
      reportCount: 0,
      hidden: false,
      removedReason: null,
    };
    tx.set(messageRef, record);
    tx.set(rateRef, { stamps: decision.stamps, updatedAt: FieldValue.serverTimestamp() });
    return messageFrom(messageRef.id, { ...record, createdAt: Timestamp.fromMillis(now) });
  });
  if (!created) throw new HttpError(500, 'could_not_send');
  return created;
}

export async function reportLiveChatMessage(
  reporterUid: string,
  messageId: string,
  reason: unknown,
  note: unknown
): Promise<{ hidden: boolean }> {
  if (!isSafeId(messageId)) throw new HttpError(404, 'Not found');
  const trimmedNote = typeof note === 'string' ? note.trim().slice(0, NOTE_MAX) : '';
  const db = getAdminDb();
  const messageRef = db.collection(COLLECTIONS.liveChatMessages).doc(messageId);
  const likeReportRef = messageRef.collection('reports').doc(reporterUid);
  const queueRef = db.collection(COLLECTIONS.reports).doc(`livechat_${messageId}_${reporterUid}`);

  return db.runTransaction(async tx => {
    const snap = await tx.get(messageRef);
    const reportSnap = await tx.get(likeReportRef);
    const message = messageFrom(messageId, snap.data());
    const decision = decideReport({
      authorId: message?.authorId ?? '',
      reporterUid,
      reportCount: message?.reportCount ?? 0,
      already: reportSnap.exists,
      hidden: message?.hidden === true,
      exists: snap.exists,
      reason,
    });
    if (!decision.ok) throwDecision(decision);
    if (!decision.duplicate) {
      tx.set(likeReportRef, {
        uid: reporterUid,
        reason,
        note: trimmedNote || null,
        createdAt: FieldValue.serverTimestamp(),
      });
      tx.set(queueRef, {
        reporterUid,
        targetType: 'live_chat',
        targetId: messageId,
        targetOwnerId: message?.authorId ?? '',
        reason,
        ...(trimmedNote ? { note: trimmedNote } : {}),
        status: 'open',
        createdAt: FieldValue.serverTimestamp(),
      });
      tx.update(messageRef, {
        reportCount: decision.reportCount,
        ...(decision.hidden ? { hidden: true, removedReason: 'reports' } : {}),
      });
    }
    return { hidden: decision.hidden };
  });
}

export async function likeLiveChatMessage(
  uid: string,
  messageId: string,
  liked: boolean
): Promise<{ liked: boolean; likeCount: number }> {
  if (!isSafeId(messageId) || typeof liked !== 'boolean') {
    throw new HttpError(400, 'could_not_send');
  }
  const db = getAdminDb();
  const messageRef = db.collection(COLLECTIONS.liveChatMessages).doc(messageId);
  const likeRef = messageRef.collection('likes').doc(uid);

  return db.runTransaction(async tx => {
    const [messageSnap, likeSnap] = await Promise.all([tx.get(messageRef), tx.get(likeRef)]);
    const message = messageFrom(messageId, messageSnap.data());
    const decision = decideLike({
      exists: messageSnap.exists,
      hidden: message?.hidden === true,
      likeCount: message?.likeCount ?? 0,
      hasLike: likeSnap.exists,
      liked,
    });
    if (!decision.ok) throwDecision(decision);
    if (decision.changed) {
      if (decision.liked) {
        tx.set(likeRef, {
          uid,
          scope: 'liveChat',
          createdAt: FieldValue.serverTimestamp(),
        });
      } else {
        tx.delete(likeRef);
      }
      const delta = decision.liked ? 1 : -1;
      tx.update(messageRef, { likeCount: FieldValue.increment(delta) });
    }
    return { liked: decision.liked, likeCount: decision.likeCount };
  });
}

export async function removeLiveChatMessage(uid: string, messageId: string): Promise<void> {
  const decision = decideRemove({ isAdmin: isAdminUid(uid), exists: true });
  if (!decision.ok) throwDecision(decision);
  if (!isSafeId(messageId)) throw new HttpError(404, 'Not found');
  const db = getAdminDb();
  const messageRef = db.collection(COLLECTIONS.liveChatMessages).doc(messageId);
  await db.runTransaction(async tx => {
    const snap = await tx.get(messageRef);
    const gate = decideRemove({ isAdmin: true, exists: snap.exists });
    if (!gate.ok) throwDecision(gate);
    tx.update(messageRef, {
      hidden: true,
      removedReason: 'admin',
      removedBy: uid,
      removedAt: FieldValue.serverTimestamp(),
    });
  });
}

export async function liveChatSession(uid: string): Promise<{
  admin: boolean;
  hiddenAuthorIds: string[];
  likedIds: string[];
}> {
  const db = getAdminDb();
  const own = await db.collection(COLLECTIONS.blocks).doc(uid).get();
  const blockedByMe = uidList(own.get('blockedUids'));
  let blockedMe: string[] = [];
  try {
    const reverse = await db.collection(COLLECTIONS.blocks).where('blockedUids', 'array-contains', uid).get();
    blockedMe = reverse.docs.map(doc => doc.id).filter(id => id !== uid);
  } catch (error) {
    console.error('[live-chat] blockers', error instanceof Error ? error.message : 'failed');
  }
  let likedIds: string[] = [];
  try {
    const likes = await db
      .collectionGroup('likes')
      .where('scope', '==', 'liveChat')
      .where('uid', '==', uid)
      .limit(200)
      .get();
    likedIds = likes.docs
      .map(doc => doc.ref.parent.parent?.id ?? '')
      .filter(id => id.length > 0);
  } catch (error) {
    console.error('[live-chat] likes', error instanceof Error ? error.message : 'failed');
  }
  return {
    admin: isAdminUid(uid),
    hiddenAuthorIds: hiddenAuthorIds(blockedByMe, blockedMe),
    likedIds,
  };
}

export type PinnedSong = {
  songId: string;
  title: string;
  artistName: string;
  artistId: string;
  coverUrl: string | null;
  audioUrl: string | null;
};

export function clientMessage(message: LiveChatMessage) {
  return {
    id: message.id,
    authorId: message.authorId,
    authorName: message.authorName,
    senderName: message.senderName,
    senderHandle: message.senderHandle,
    authorPhotoUrl: message.authorPhotoUrl,
    text: message.text,
    createdAtMs: message.createdAtMs,
    replyToId: message.replyToId,
    replyToName: message.replyToName,
    replyToText: message.replyToText,
    likeCount: message.likeCount,
    hidden: message.hidden,
  };
}

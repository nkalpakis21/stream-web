/**
 * Notification HTTP handlers.
 *
 * POST /api/push/dm
 * GET/POST /api/notifications/prefs
 * GET /api/notifications/badge
 * POST /api/notifications/events
 * POST /api/notifications/follow
 * POST /api/notifications/like
 * POST /api/notifications/comment
 *
 * Auth is Authorization: Bearer <Firebase ID token>. The uid always comes
 * from that token. DMs do not create activity notices.
 */

import { NextRequest } from 'next/server';
import { z } from 'zod';
import { errorResponse, HttpError, requireUser } from '@/lib/api/requireAuth';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { getAdminDb } from '@/lib/firebase/admin';
import { noStoreJson } from '@/lib/http/noStore';
import { platformFromRequest } from '@/lib/funnel/platform';
import { notifyComment, notifyFollow, notifyLike, readActorFace } from '@/lib/server/activityNotify';
import { dmPushBody, dmPushTitle } from '@/lib/notifications/copy';
import { recordFunnelEvent } from '@/lib/server/funnel';
import { countBadge } from '@/lib/server/notificationBadge';
import {
  NOTIFICATION_EVENTS,
  PUSH_KINDS,
  dmPushRecipients,
  isSafeId,
  normalizePushPrefs,
  type PushPrefs,
} from '@/lib/server/notificationModel';
import { deliverUserPush, readPushPrefs, writePushPrefs } from '@/lib/server/pushDelivery';
import { readJsonBody } from '@/lib/server/readJson';
import { FieldValue } from 'firebase-admin/firestore';

const idSchema = z.string().trim().regex(/^[A-Za-z0-9_-]{1,128}$/);

type TokenVerifier = (idToken: string) => Promise<{ uid: string }>;

type DmMessage = {
  conversationId: string;
  senderId: string;
  content: string;
  deletedAt: unknown;
};

type DmConversation = {
  participants: string[];
};

type DmHooks = {
  verifyToken?: TokenVerifier | null;
  loadMessage?: ((messageId: string) => Promise<DmMessage | null>) | null;
  loadConversation?: ((conversationId: string) => Promise<DmConversation | null>) | null;
  blocked?: ((recipientUid: string, senderUid: string) => Promise<boolean>) | null;
  dmEnabled?: ((uid: string) => Promise<boolean>) | null;
  deliver?: ((uid: string, input: { conversationId: string; messageId: string; body: string }) => Promise<void>) | null;
  senderName?: ((uid: string) => Promise<string | null>) | null;
};

let dmHooks: DmHooks | null = null;
let verifyForTests: TokenVerifier | null = null;
let followForTests: ((uid: string, followId: string) => Promise<{ notified: boolean }>) | null = null;
let likeForTests: ((uid: string, songId: string) => Promise<{ notified: boolean }>) | null = null;
let commentForTests: ((uid: string, commentId: string) => Promise<{ notified: boolean }>) | null = null;
let prefsReadForTests: ((uid: string) => Promise<PushPrefs>) | null = null;
let prefsWriteForTests: ((uid: string, prefs: PushPrefs) => Promise<void>) | null = null;
let badgeForTests: ((uid: string) => Promise<{ dms: number; activity: number; total: number }>) | null = null;
let eventsWriteForTests: ((uid: string, event: Record<string, unknown>) => Promise<void>) | null = null;

function testGuard(name: string): void {
  if (process.env.NODE_ENV === 'production') {
    throw new Error(`${name} is disabled in production`);
  }
}

export function setPushDmForTests(hooks: DmHooks | null): void {
  testGuard('setPushDmForTests');
  dmHooks = hooks;
}

export function setNotificationHttpForTests(
  hooks: {
    verifyToken?: TokenVerifier | null;
    follow?: typeof followForTests;
    like?: typeof likeForTests;
    comment?: typeof commentForTests;
    readPrefs?: typeof prefsReadForTests;
    writePrefs?: typeof prefsWriteForTests;
    badge?: typeof badgeForTests;
    writeEvent?: typeof eventsWriteForTests;
  } | null
): void {
  testGuard('setNotificationHttpForTests');
  verifyForTests = hooks?.verifyToken ?? null;
  followForTests = hooks?.follow ?? null;
  likeForTests = hooks?.like ?? null;
  commentForTests = hooks?.comment ?? null;
  prefsReadForTests = hooks?.readPrefs ?? null;
  prefsWriteForTests = hooks?.writePrefs ?? null;
  badgeForTests = hooks?.badge ?? null;
  eventsWriteForTests = hooks?.writeEvent ?? null;
}

const dmBody = z.object({ conversationId: idSchema, messageId: idSchema }).strict();
const followBody = z.object({ followId: idSchema }).strict();
const likeBody = z.object({ songId: idSchema }).strict();
const commentBody = z.object({ commentId: idSchema }).strict();
const prefsBody = z
  .object({
    dm: z.boolean(),
    follow: z.boolean(),
    like: z.boolean(),
    comment: z.boolean(),
    songReady: z.boolean(),
  })
  .strict();
const eventsBody = z
  .object({
    event: z.enum(NOTIFICATION_EVENTS),
    granted: z.boolean().optional(),
    type: z.enum(PUSH_KINDS).optional(),
    notificationId: idSchema.optional(),
  })
  .strict();

async function authed(request: NextRequest): Promise<string> {
  return requireUser(request, {
    verifyToken: dmHooks?.verifyToken ?? verifyForTests ?? undefined,
  });
}

async function senderDisplayName(uid: string): Promise<string | null> {
  if (dmHooks?.senderName) return dmHooks.senderName(uid);
  if (dmHooks) return null;
  const face = await readActorFace(uid);
  return face.name;
}

async function loadMessage(messageId: string): Promise<DmMessage | null> {
  if (dmHooks?.loadMessage) return dmHooks.loadMessage(messageId);
  const snap = await getAdminDb().collection(COLLECTIONS.messages).doc(messageId).get();
  if (!snap.exists) return null;
  return {
    conversationId: String(snap.get('conversationId') ?? ''),
    senderId: String(snap.get('senderId') ?? ''),
    content: typeof snap.get('content') === 'string' ? snap.get('content') : '',
    deletedAt: snap.get('deletedAt'),
  };
}

async function loadConversation(conversationId: string): Promise<DmConversation | null> {
  if (dmHooks?.loadConversation) return dmHooks.loadConversation(conversationId);
  const snap = await getAdminDb().collection(COLLECTIONS.conversations).doc(conversationId).get();
  if (!snap.exists) return null;
  const participants = snap.get('participants');
  return {
    participants: Array.isArray(participants)
      ? participants.filter((id): id is string => typeof id === 'string')
      : [],
  };
}

async function recipientBlockedSender(recipientUid: string, senderUid: string): Promise<boolean> {
  if (dmHooks?.blocked) return dmHooks.blocked(recipientUid, senderUid);
  const snap = await getAdminDb().collection(COLLECTIONS.blocks).doc(recipientUid).get();
  const blocked = snap.get('blockedUids');
  return Array.isArray(blocked) && blocked.includes(senderUid);
}

async function dmEnabled(uid: string): Promise<boolean> {
  if (dmHooks?.dmEnabled) return dmHooks.dmEnabled(uid);
  const prefs = await readPushPrefs(uid);
  return prefs.dm;
}

export async function pushDmPOST(request: NextRequest) {
  try {
    const uid = await authed(request);
    const parsedBody = await readJsonBody(request);
    if (!parsedBody.ok) return parsedBody.response;
    const parsed = dmBody.safeParse(parsedBody.value);
    if (!parsed.success) return noStoreJson({ error: 'Invalid request' }, 400);

    const message = await loadMessage(parsed.data.messageId);
    if (!message || message.deletedAt != null) return noStoreJson({ error: 'Message not found' }, 404);
    if (message.conversationId !== parsed.data.conversationId) {
      return noStoreJson({ error: 'Message not found' }, 404);
    }
    if (message.senderId !== uid) return noStoreJson({ error: 'Forbidden' }, 403);

    const conversation = await loadConversation(parsed.data.conversationId);
    if (!conversation) return noStoreJson({ error: 'Conversation not found' }, 404);
    if (!conversation.participants.includes(uid)) return noStoreJson({ error: 'Forbidden' }, 403);

    const blockedSender = new Set<string>();
    const dmDisabled = new Set<string>();
    for (const participant of conversation.participants) {
      if (participant === uid) continue;
      const recipientBlocked = await recipientBlockedSender(participant, uid);
      const senderBlocked = await recipientBlockedSender(uid, participant);
      if (recipientBlocked || senderBlocked) blockedSender.add(participant);
      else if (!(await dmEnabled(participant))) dmDisabled.add(participant);
    }
    const recipients = dmPushRecipients({
      participants: conversation.participants,
      senderUid: uid,
      blockedSender,
      dmDisabled,
    });
    const body = dmPushBody(message.content);
    const title = dmPushTitle(await senderDisplayName(uid));
    for (const recipient of recipients) {
      if (dmHooks?.deliver) {
        await dmHooks.deliver(recipient, {
          conversationId: parsed.data.conversationId,
          messageId: parsed.data.messageId,
          body,
        });
        continue;
      }
      await deliverUserPush({
        uid: recipient,
        kind: 'dm',
        title,
        body,
        data: {
          type: 'dm',
          conversationId: parsed.data.conversationId,
          messageId: parsed.data.messageId,
        },
      });
    }
    return noStoreJson({ ok: true });
  } catch (error) {
    if (error instanceof HttpError) return errorResponse(error);
    console.error('[push] dm', error instanceof Error ? error.message : 'failed');
    return noStoreJson({ error: 'Could not send that notification' }, 500);
  }
}

export async function prefsGET(request: NextRequest) {
  try {
    const uid = await authed(request);
    const prefs = prefsReadForTests ? await prefsReadForTests(uid) : await readPushPrefs(uid);
    return noStoreJson(normalizePushPrefs(prefs));
  } catch (error) {
    if (error instanceof HttpError) return errorResponse(error);
    console.error('[notifications] prefs', error instanceof Error ? error.message : 'failed');
    return noStoreJson({ error: 'Could not load notification settings' }, 500);
  }
}

export async function prefsPOST(request: NextRequest) {
  try {
    const uid = await authed(request);
    const parsedBody = await readJsonBody(request);
    if (!parsedBody.ok) return parsedBody.response;
    const parsed = prefsBody.safeParse(parsedBody.value);
    if (!parsed.success) return noStoreJson({ error: 'Invalid request' }, 400);
    const prefs = normalizePushPrefs(parsed.data);
    if (prefsWriteForTests) await prefsWriteForTests(uid, prefs);
    else await writePushPrefs(uid, prefs);
    return noStoreJson(prefs);
  } catch (error) {
    if (error instanceof HttpError) return errorResponse(error);
    console.error('[notifications] prefs', error instanceof Error ? error.message : 'failed');
    return noStoreJson({ error: 'Could not save notification settings' }, 500);
  }
}

export async function badgeGET(request: NextRequest) {
  try {
    const uid = await authed(request);
    const counts = badgeForTests ? await badgeForTests(uid) : await countBadge(uid);
    return noStoreJson(counts);
  } catch (error) {
    if (error instanceof HttpError) return errorResponse(error);
    console.error('[notifications] badge', error instanceof Error ? error.message : 'failed');
    return noStoreJson({ error: 'Could not load the badge' }, 500);
  }
}

export async function eventsPOST(request: NextRequest) {
  try {
    const uid = await authed(request);
    const parsedBody = await readJsonBody(request);
    if (!parsedBody.ok) return parsedBody.response;
    const parsed = eventsBody.safeParse(parsedBody.value);
    if (!parsed.success) return noStoreJson({ error: 'Invalid request' }, 400);
    const record: Record<string, unknown> = {
      uid,
      event: parsed.data.event,
      createdAt: FieldValue.serverTimestamp(),
    };
    if (parsed.data.granted !== undefined) record.granted = parsed.data.granted;
    if (parsed.data.type) record.type = parsed.data.type;
    if (parsed.data.notificationId) record.notificationId = parsed.data.notificationId;
    if (eventsWriteForTests) await eventsWriteForTests(uid, record);
    else {
      await getAdminDb().collection(COLLECTIONS.notificationEvents).add(record);
    }
    recordFunnelEvent(
      uid,
      parsed.data.event,
      {
        ...(parsed.data.granted !== undefined ? { granted: parsed.data.granted } : {}),
        ...(parsed.data.type ? { type: parsed.data.type } : {}),
        ...(parsed.data.notificationId ? { notificationId: parsed.data.notificationId } : {}),
      },
      platformFromRequest(request)
    );
    return noStoreJson({ ok: true });
  } catch (error) {
    if (error instanceof HttpError) return errorResponse(error);
    console.error('[notifications] events', error instanceof Error ? error.message : 'failed');
    return noStoreJson({ error: 'Could not record that event' }, 500);
  }
}

async function actionPOST(
  request: NextRequest,
  schema: z.ZodType<{ followId: string } | { songId: string } | { commentId: string }>,
  run: (uid: string, id: string) => Promise<{ notified: boolean }>
) {
  const uid = await authed(request);
  const parsedBody = await readJsonBody(request);
  if (!parsedBody.ok) return parsedBody.response;
  const parsed = schema.safeParse(parsedBody.value);
  if (!parsed.success || !isSafeId(Object.values(parsed.data)[0])) {
    return noStoreJson({ error: 'Invalid request' }, 400);
  }
  const id = Object.values(parsed.data)[0] as string;
  const result = await run(uid, id);
  return noStoreJson({ ok: true, notified: result.notified });
}

export async function followPOST(request: NextRequest) {
  try {
    return await actionPOST(request, followBody, (uid, followId) =>
      followForTests ? followForTests(uid, followId) : notifyFollow(uid, followId)
    );
  } catch (error) {
    if (error instanceof HttpError) return errorResponse(error);
    console.error('[notifications] follow', error instanceof Error ? error.message : 'failed');
    return noStoreJson({ error: 'Could not record that follow' }, 500);
  }
}

export async function likePOST(request: NextRequest) {
  try {
    return await actionPOST(request, likeBody, (uid, songId) =>
      likeForTests ? likeForTests(uid, songId) : notifyLike(uid, songId)
    );
  } catch (error) {
    if (error instanceof HttpError) return errorResponse(error);
    console.error('[notifications] like', error instanceof Error ? error.message : 'failed');
    return noStoreJson({ error: 'Could not record that like' }, 500);
  }
}

export async function commentPOST(request: NextRequest) {
  try {
    return await actionPOST(request, commentBody, (uid, commentId) =>
      commentForTests ? commentForTests(uid, commentId) : notifyComment(uid, commentId)
    );
  } catch (error) {
    if (error instanceof HttpError) return errorResponse(error);
    console.error('[notifications] comment', error instanceof Error ? error.message : 'failed');
    return noStoreJson({ error: 'Could not record that comment' }, 500);
  }
}

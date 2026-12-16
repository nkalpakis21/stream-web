/**
 * Push delivery for DMs, follows, likes, comments, and song ready.
 * Preferences gate the push. Non-DM kinds are capped at one per 15 minutes
 * per recipient. The cap doc is users/{uid}/private/pushCaps (client-unwritable).
 * Every payload includes badge and the deep-link data for that kind.
 * DeviceNotRegistered tokens are removed.
 */

import { Timestamp } from 'firebase-admin/firestore';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { getAdminDb } from '@/lib/firebase/admin';
import {
  isExpoPushToken,
  pushTokenDocId,
  readOwnerPushTokens,
  sendExpoAndDrop,
  usingSongReadyPushHooks,
} from '@/lib/server/expoPush';
import { countBadge } from '@/lib/server/notificationBadge';
import {
  defaultPushPrefs,
  millisOf,
  normalizePushPrefs,
  prefsAllow,
  pushCapDecision,
  pushCapField,
  pushData,
  type PushData,
  type PushKind,
  type PushPrefs,
} from '@/lib/server/notificationModel';

export type PushRequest = {
  uid: string;
  kind: PushKind;
  title: string;
  body: string;
  data: PushData;
};

type PrefsReader = (uid: string) => Promise<PushPrefs>;
type Claimer = (uid: string, kind: PushKind, nowMs: number) => Promise<boolean>;
type TokenReader = (uid: string) => Promise<string[]>;
type BadgeReader = (uid: string) => Promise<number>;
type Sender = (
  uid: string,
  messages: { to: string; title: string; body: string; data: Record<string, string>; badge: number }[]
) => Promise<void>;

let prefsForTests: PrefsReader | null = null;
let claimForTests: Claimer | null = null;
let tokensForTests: TokenReader | null = null;
let badgeForTests: BadgeReader | null = null;
let sendForTests: Sender | null = null;
let nowForTests: (() => number) | null = null;

export function setPushDeliveryForTests(
  hooks: {
    prefs?: PrefsReader | null;
    claim?: Claimer | null;
    tokens?: TokenReader | null;
    badge?: BadgeReader | null;
    send?: Sender | null;
    now?: (() => number) | null;
  } | null
): void {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('setPushDeliveryForTests is disabled in production');
  }
  prefsForTests = hooks?.prefs ?? null;
  claimForTests = hooks?.claim ?? null;
  tokensForTests = hooks?.tokens ?? null;
  badgeForTests = hooks?.badge ?? null;
  sendForTests = hooks?.send ?? null;
  nowForTests = hooks?.now ?? null;
}

export async function readPushPrefs(uid: string): Promise<PushPrefs> {
  if (process.env.NODE_ENV !== 'production' && prefsForTests) return prefsForTests(uid);
  const snap = await getAdminDb()
    .collection(COLLECTIONS.users)
    .doc(uid)
    .collection('private')
    .doc('notificationPrefs')
    .get();
  if (!snap.exists) return defaultPushPrefs();
  return normalizePushPrefs(snap.data());
}

export async function writePushPrefs(uid: string, prefs: PushPrefs): Promise<void> {
  await getAdminDb()
    .collection(COLLECTIONS.users)
    .doc(uid)
    .collection('private')
    .doc('notificationPrefs')
    .set({
      dm: prefs.dm,
      follow: prefs.follow,
      like: prefs.like,
      comment: prefs.comment,
      songReady: prefs.songReady,
      updatedAt: Timestamp.now(),
    });
}

/**
 * Transactional cap. DMs always pass and do not write the doc.
 * A missing doc, or a stamp older than 15 minutes, allows the send and
 * records now. Errors fail closed so a broken stamp cannot spam.
 */
export async function claimPushSlot(uid: string, kind: PushKind, nowMs = Date.now()): Promise<boolean> {
  const field = pushCapField(kind);
  if (!field) return true;
  if (process.env.NODE_ENV !== 'production' && claimForTests) {
    return claimForTests(uid, kind, nowMs);
  }
  const db = getAdminDb();
  const ref = db.collection(COLLECTIONS.users).doc(uid).collection('private').doc('pushCaps');
  try {
    return await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const last = snap.exists ? millisOf(snap.get(field)) : null;
      const decision = pushCapDecision(last, nowMs, kind);
      if (!decision.allow || decision.nextSentAtMs == null) return false;
      tx.set(ref, { [field]: Timestamp.fromMillis(decision.nextSentAtMs) }, { merge: true });
      return true;
    });
  } catch (error) {
    console.error('[push] cap', kind, error instanceof Error ? error.message : 'failed');
    return false;
  }
}

export async function listIosPushTokens(uid: string): Promise<string[]> {
  if (process.env.NODE_ENV !== 'production' && tokensForTests) return tokensForTests(uid);
  return readOwnerPushTokens(uid);
}

async function badgeCount(uid: string): Promise<number> {
  if (process.env.NODE_ENV !== 'production' && badgeForTests) return badgeForTests(uid);
  try {
    const counts = await countBadge(uid);
    return counts.total;
  } catch (error) {
    console.error('[push] badge', error instanceof Error ? error.message : 'failed');
    return 0;
  }
}

/**
 * Best-effort. Never throws. A disabled preference or a live cap skips the send.
 * The activity notice, when there is one, is already written by the caller.
 */
export async function deliverUserPush(input: PushRequest): Promise<boolean> {
  try {
    if (!input.uid) return false;
    const legacySongReady =
      input.kind === 'song_ready' &&
      usingSongReadyPushHooks() &&
      !prefsForTests &&
      !claimForTests &&
      !sendForTests;
    if (!legacySongReady) {
      const prefs = await readPushPrefs(input.uid);
      if (!prefsAllow(prefs, input.kind)) return false;
      const nowMs = nowForTests ? nowForTests() : Date.now();
      const allowed = await claimPushSlot(input.uid, input.kind, nowMs);
      if (!allowed) return false;
    }
    const tokens = await listIosPushTokens(input.uid);
    const data = pushData(input.data);
    const badge = legacySongReady ? 0 : await badgeCount(input.uid);
    const messages = tokens.filter(isExpoPushToken).map((token) => ({
      to: token,
      title: input.title,
      body: input.body,
      data,
      badge,
    }));
    if (messages.length === 0) return false;
    if (process.env.NODE_ENV !== 'production' && sendForTests) {
      await sendForTests(input.uid, messages);
      return true;
    }
    await sendExpoAndDrop(input.uid, messages);
    return true;
  } catch (error) {
    console.error('[push]', input.kind, error instanceof Error ? error.message : 'failed');
    return false;
  }
}

export function pushTokenId(token: string): string {
  return pushTokenDocId(token);
}

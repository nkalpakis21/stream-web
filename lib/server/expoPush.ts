/**
 * Best-effort Expo push when a song's first audio is stored.
 * A failure here must not fail or delay the MusicGPT webhook.
 *
 * song_ready data keeps artistId so the shipped iOS app can open the artist.
 * notificationId is included when the activity notice already exists.
 * The payload also carries badge. Delivery, prefs, and the 15-minute cap
 * live in pushDelivery.
 */

import { createHash } from 'crypto';
import { waitUntil } from '@vercel/functions';
import { FieldValue } from 'firebase-admin/firestore';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { getAdminDb } from '@/lib/firebase/admin';

export const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';

const EXPO_TOKEN = /^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_-]{8,160}\]$/;

export const SONG_READY_BODY = 'Tap to play';

export type ExpoPushMessage = {
  to: string;
  title: string;
  body: string;
  data: Record<string, string>;
  badge: number;
};

export type SongReadyMessage = ExpoPushMessage;

type TokenLister = (uid: string) => Promise<string[]>;
type PushSender = (messages: ExpoPushMessage[]) => Promise<unknown>;
type TokenDeleter = (uid: string, token: string) => Promise<void>;

let tokensForTests: TokenLister | null = null;
let senderForTests: PushSender | null = null;
let deleteForTests: TokenDeleter | null = null;

export function setSongReadyPushForTests(
  hooks: {
    tokens?: TokenLister | null;
    send?: PushSender | null;
    deleteToken?: TokenDeleter | null;
  } | null
): void {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('setSongReadyPushForTests is disabled in production');
  }
  tokensForTests = hooks?.tokens ?? null;
  senderForTests = hooks?.send ?? null;
  deleteForTests = hooks?.deleteToken ?? null;
}

export function isExpoPushToken(value: unknown): value is string {
  return typeof value === 'string' && EXPO_TOKEN.test(value);
}

/** Stable doc id so registering the same token twice updates one document. */
export function pushTokenDocId(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function songReadyMessageText(title: string): string {
  const clean = title.replace(/\s+/g, ' ').trim().slice(0, 80);
  return `${clean || 'Your song'} is ready`;
}

export function songReadyPushMessages(
  tokens: readonly string[],
  input: { title: string; songId: string; artistId: string; notificationId?: string; badge?: number }
): SongReadyMessage[] {
  const title = songReadyMessageText(input.title);
  const data: Record<string, string> = {
    type: 'song_ready',
    songId: input.songId,
    artistId: input.artistId,
  };
  if (input.notificationId) data.notificationId = input.notificationId;
  const badge = input.badge ?? 0;
  return tokens.filter(isExpoPushToken).map(token => ({
    to: token,
    title,
    body: SONG_READY_BODY,
    data,
    badge,
  }));
}

/**
 * Tickets come back in the same order as the messages we sent.
 * Only DeviceNotRegistered is stale. Other errors stay stored.
 */
export function expoUnregisteredTokens(
  messages: readonly { to: string }[],
  body: unknown
): string[] {
  if (!body || typeof body !== 'object' || !('data' in body)) return [];
  const data = (body as { data?: unknown }).data;
  if (!Array.isArray(data)) return [];
  const dropped: string[] = [];
  data.forEach((ticket, index) => {
    if (!ticket || typeof ticket !== 'object') return;
    const record = ticket as { status?: unknown; details?: { error?: unknown } };
    if (record.status !== 'error' || record.details?.error !== 'DeviceNotRegistered') return;
    const token = messages[index]?.to;
    if (token) dropped.push(token);
  });
  return dropped;
}

export function usingSongReadyPushHooks(): boolean {
  return tokensForTests != null || senderForTests != null || deleteForTests != null;
}

export async function readOwnerPushTokens(uid: string): Promise<string[]> {
  if (process.env.NODE_ENV !== 'production' && tokensForTests) {
    return tokensForTests(uid);
  }
  if (process.env.NODE_TEST_CONTEXT) return [];
  const snap = await getAdminDb()
    .collection(COLLECTIONS.users)
    .doc(uid)
    .collection('pushTokens')
    .get();
  const tokens: string[] = [];
  for (const doc of snap.docs) {
    const token = doc.get('token');
    const platform = doc.get('platform');
    if (platform === 'ios' && isExpoPushToken(token)) tokens.push(token);
  }
  return tokens;
}

async function postExpo(messages: ExpoPushMessage[]): Promise<unknown> {
  if (process.env.NODE_ENV !== 'production' && senderForTests) {
    return senderForTests(messages);
  }
  if (process.env.NODE_TEST_CONTEXT) return null;
  const response = await fetch(EXPO_PUSH_URL, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(messages),
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) {
    console.error('[push] expo status', response.status);
    return null;
  }
  return response.json().catch(() => null);
}

export async function removeStoredPushToken(uid: string, token: string): Promise<void> {
  if (process.env.NODE_ENV !== 'production' && deleteForTests) {
    await deleteForTests(uid, token);
    return;
  }
  if (process.env.NODE_TEST_CONTEXT) return;
  await getAdminDb()
    .collection(COLLECTIONS.users)
    .doc(uid)
    .collection('pushTokens')
    .doc(pushTokenDocId(token))
    .delete();
}

export async function sendExpoAndDrop(uid: string, messages: readonly ExpoPushMessage[]): Promise<void> {
  for (let i = 0; i < messages.length; i += 100) {
    const chunk = messages.slice(i, i + 100);
    const body = await postExpo(chunk);
    for (const token of expoUnregisteredTokens(chunk, body)) {
      try {
        await removeStoredPushToken(uid, token);
      } catch (error) {
        console.error('[push] drop token', error instanceof Error ? error.message : 'failed');
      }
    }
  }
}

async function sendSongReady(input: {
  ownerId: string;
  title: string;
  songId: string;
  artistId: string;
  notificationId?: string;
}): Promise<void> {
  if (!input.ownerId || !input.songId || !input.artistId) return;
  if (usingSongReadyPushHooks()) {
    const tokens = await readOwnerPushTokens(input.ownerId);
    const messages = songReadyPushMessages(tokens, input);
    if (messages.length === 0) return;
    await sendExpoAndDrop(input.ownerId, messages);
    return;
  }
  const { deliverUserPush } = await import('./pushDelivery');
  await deliverUserPush({
    uid: input.ownerId,
    kind: 'song_ready',
    title: songReadyMessageText(input.title),
    body: SONG_READY_BODY,
    data: {
      type: 'song_ready',
      songId: input.songId,
      artistId: input.artistId,
      notificationId: input.notificationId,
    },
  });
}

function keepAlive(task: Promise<unknown>): void {
  try {
    waitUntil(task);
  } catch {
    // Outside a Vercel request the promise still runs on its own.
  }
}

/**
 * Fire-and-forget. Never throws. Does not block the webhook response.
 */
export function notifyOwnerSongReady(input: {
  ownerId: string;
  title: string;
  songId: string;
  artistId: string;
  notificationId?: string;
}): void {
  const task = sendSongReady(input).catch(error => {
    console.error('[push] song_ready', error instanceof Error ? error.message : 'failed');
  });
  keepAlive(task);
}

export async function saveOwnerPushToken(uid: string, token: string): Promise<void> {
  const id = pushTokenDocId(token);
  await getAdminDb()
    .collection(COLLECTIONS.users)
    .doc(uid)
    .collection('pushTokens')
    .doc(id)
    .set(
      {
        token,
        platform: 'ios',
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
}

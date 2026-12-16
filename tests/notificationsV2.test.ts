import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { afterEach, describe, it } from 'node:test';
import { NextRequest } from 'next/server';
import { Timestamp } from 'firebase-admin/firestore';
import { setAdminDbForTests } from '../lib/firebase/admin';
import {
  isClientFunnelEvent,
  isFunnelEvent,
  sanitizeFunnelProps,
  setFunnelStoreForTests,
} from '../lib/server/funnel';
import {
  LIKE_ACTOR_CAP,
  PUSH_CAP_MS,
  applyLikeActor,
  badgeTotal,
  commentNoticeId,
  defaultPushPrefs,
  dmPushRecipients,
  followNoticeId,
  isLatestDmUnread,
  likeNoticeId,
  nextLikeFields,
  nextPushCap,
  normalizePushPrefs,
  prefsAllow,
  pushCapDecision,
  pushData,
  readLikeGroup,
  shouldNotify,
} from '../lib/server/notificationModel';
import {
  badgeGET,
  commentPOST,
  eventsPOST,
  followPOST,
  likePOST,
  prefsGET,
  prefsPOST,
  pushDmPOST,
  setNotificationHttpForTests,
  setPushDmForTests,
} from '../lib/server/notificationHttp';
import { commentListEmptyCopy, DELETED_ONLY_COMMENT, NO_COMMENTS } from '../lib/comments/emptyCopy';
import { notifyComment, notifyFollow, notifyLike } from '../lib/server/activityNotify';
import {
  LISTENER_NAME,
  commentNoticeBody,
  commentNoticeText,
  dmPushBody,
  dmPushTitle,
  followNoticeText,
  likeNoticeText,
  noticePath,
  noticeTitle,
} from '../lib/notifications/copy';
import { HttpError } from '../lib/api/requireAuth';
import { claimPushSlot, deliverUserPush, setPushDeliveryForTests } from '../lib/server/pushDelivery';
import { notifyOwnerSongReady, setSongReadyPushForTests, songReadyPushMessages } from '../lib/server/expoPush';

function jsonRequest(url: string, method: string, body?: unknown, authorization?: string): NextRequest {
  const headers = new Headers();
  if (authorization) headers.set('authorization', authorization);
  return new NextRequest(url, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

const bearer = 'Bearer token';

afterEach(() => {
  setPushDmForTests(null);
  setNotificationHttpForTests(null);
  setPushDeliveryForTests(null);
  setSongReadyPushForTests(null);
  setFunnelStoreForTests(null);
  setAdminDbForTests(null);
});

describe('like grouping', () => {
  it('keeps one unread group, caps actors at the last three, and starts over once read', () => {
    assert.equal(likeNoticeId('owner', 'song-1'), 'like_owner_song-1');
    assert.equal(shouldNotify('ada', 'ada'), false);
    assert.equal(shouldNotify('ada', 'owner'), true);
    assert.equal(shouldNotify('ada', 'owner', { actorBlockedUids: ['owner'] }), false);
    assert.equal(shouldNotify('ada', 'owner', { recipientBlockedUids: ['ada'] }), false);
    assert.equal(shouldNotify('ada', 'owner', { actorBlockedUids: ['someone'] }), true);

    const first = applyLikeActor(null, 'ada', 'Ada');
    assert.deepEqual(first.actorUids, ['ada']);
    assert.deepEqual(first.actorNames, ['Ada']);
    assert.equal(first.actorCount, 1);
    assert.equal(first.newlyCounted, true);
    assert.equal(first.read, false);

    const second = applyLikeActor({ ...first, createdAtMs: 10 }, 'bea', 'Bea');
    assert.deepEqual(second.actorUids, ['bea', 'ada']);
    assert.deepEqual(second.actorNames, ['Bea', 'Ada']);
    assert.equal(second.actorCount, 2);
    assert.equal(second.createdAtMs, 10);

    const repeat = applyLikeActor(second, 'ada', 'Ada');
    assert.deepEqual(repeat.actorUids, ['ada', 'bea']);
    assert.equal(repeat.actorCount, 2);
    assert.equal(repeat.newlyCounted, false);
    assert.deepEqual(repeat.countedActorUids, ['ada', 'bea']);

    let group = repeat;
    group = applyLikeActor(group, 'cara', 'Cara');
    group = applyLikeActor(group, 'dee', 'Dee');
    assert.equal(group.actorUids.length, LIKE_ACTOR_CAP);
    assert.deepEqual(group.actorUids, ['dee', 'cara', 'ada']);
    assert.deepEqual(group.actorNames, ['Dee', 'Cara', 'Ada']);
    assert.equal(group.actorCount, 4);
    assert.equal(group.countedActorUids.includes('bea'), true);

    const read = applyLikeActor({ ...group, read: true, createdAtMs: 10 }, 'ed', 'Ed');
    assert.deepEqual(read.actorUids, ['ed']);
    assert.equal(read.actorCount, 1);
    assert.equal(read.createdAtMs, null);

    const deleted = applyLikeActor({ ...group, deleted: true }, 'fay', 'Fay');
    assert.deepEqual(deleted.actorUids, ['fay']);
    assert.equal(deleted.actorCount, 1);

    const fields = nextLikeFields({
      id: 'like_owner_song-1',
      recipientUid: 'owner',
      songId: 'song-1',
      actorUid: 'bea',
      actorName: 'Bea',
      current: { read: false, actorUids: ['ada'], actorCount: 1, createdAt: 10, deletedAt: null },
      nowMs: 99,
    });
    assert.equal(fields.createdAtMs, 10);
    assert.deepEqual(fields.fields.actorUids, ['bea', 'ada']);
    assert.equal(fields.fields.actorCount, 2);
    assert.equal(fields.fields.read, false);
    assert.equal(fields.fields.userId, 'owner');
    assert.equal(fields.fields.type, 'like');

    const reopened = nextLikeFields({
      id: 'like_owner_song-1',
      recipientUid: 'owner',
      songId: 'song-1',
      actorUid: 'cara',
      actorName: 'Cara',
      current: { read: true, actorUids: ['ada', 'bea'], actorCount: 4, createdAt: 10 },
      nowMs: 50,
    });
    assert.equal(reopened.createdAtMs, 50);
    assert.deepEqual(reopened.fields.actorUids, ['cara']);
    assert.equal(reopened.fields.actorCount, 1);
    assert.equal(readLikeGroup(reopened.fields)?.read, false);
  });
});

describe('push cap', () => {
  it('allows one non-DM push per type per 15 minutes and never caps DMs', () => {
    assert.deepEqual(pushCapDecision(null, 1_000, 'like'), { allow: true, nextSentAtMs: 1_000 });
    assert.deepEqual(pushCapDecision(1_000, 1_000 + PUSH_CAP_MS - 1, 'like'), {
      allow: false,
      nextSentAtMs: 1_000,
    });
    assert.deepEqual(pushCapDecision(1_000, 1_000 + PUSH_CAP_MS, 'like'), {
      allow: true,
      nextSentAtMs: 1_000 + PUSH_CAP_MS,
    });
    assert.deepEqual(pushCapDecision(1_000, 1_000, 'dm'), { allow: true, nextSentAtMs: null });

    const like = nextPushCap({}, 'like', 5_000);
    assert.equal(like.allow, true);
    const follow = nextPushCap(like.state, 'follow', 5_000);
    assert.equal(follow.allow, true);
    assert.equal(follow.state.like, 5_000);
    assert.equal(follow.state.follow, 5_000);
    const again = nextPushCap(follow.state, 'like', 5_000 + 1_000);
    assert.equal(again.allow, false);
    assert.equal(again.state.follow, 5_000);
    const dm = nextPushCap(again.state, 'dm', 5_000);
    assert.equal(dm.allow, true);
    assert.deepEqual(dm.state, again.state);
    const later = nextPushCap(again.state, 'comment', 5_000 + PUSH_CAP_MS);
    assert.equal(later.allow, true);
    assert.equal(later.state.comment, 5_000 + PUSH_CAP_MS);
    assert.equal(later.state.like, 5_000);
  });

  it('stores the cap in a transaction and leaves DMs uncapped', async () => {
    let stored: Record<string, unknown> | undefined;
    const ref = {
      get: async () => ({
        exists: stored !== undefined,
        get(field: string) {
          return stored?.[field];
        },
      }),
    };
    setAdminDbForTests({
      collection() {
        return {
          doc() {
            return {
              collection() {
                return { doc: () => ref };
              },
            };
          },
        };
      },
      async runTransaction(fn: (tx: {
        get: () => Promise<{ exists: boolean; get: (field: string) => unknown }>;
        set: (target: unknown, data: Record<string, unknown>, options?: { merge?: boolean }) => void;
      }) => Promise<boolean>) {
        return fn({
          get: () => ref.get(),
          set(_target, data, options) {
            stored = options?.merge && stored ? { ...stored, ...data } : { ...data };
          },
        });
      },
    });

    const stamp = (field: string) => (stored?.[field] as { toMillis: () => number }).toMillis();
    assert.equal(await claimPushSlot('alice', 'dm', 0), true);
    assert.equal(stored === undefined, true);
    assert.equal(await claimPushSlot('alice', 'like', 1_000), true);
    assert.equal(stamp('like'), 1_000);
    assert.equal(await claimPushSlot('alice', 'like', 1_000 + PUSH_CAP_MS - 1), false);
    assert.equal(await claimPushSlot('alice', 'follow', 2_000), true);
    assert.equal(stamp('follow'), 2_000);
    assert.equal(await claimPushSlot('alice', 'like', 1_000 + PUSH_CAP_MS), true);
    assert.equal(stamp('like'), 1_000 + PUSH_CAP_MS);
  });
});

describe('push prefs and payloads', () => {
  it('defaults every toggle to true and only accepts booleans', () => {
    assert.deepEqual(defaultPushPrefs(), {
      dm: true,
      follow: true,
      like: true,
      comment: true,
      songReady: true,
    });
    assert.equal(prefsAllow(normalizePushPrefs(null), 'dm'), true);
    const prefs = normalizePushPrefs({ dm: false, like: false, songReady: 'no', extra: true });
    assert.equal(prefs.dm, false);
    assert.equal(prefs.like, false);
    assert.equal(prefs.follow, true);
    assert.equal(prefs.songReady, true);
    assert.equal(prefsAllow(prefs, 'song_ready'), true);
    assert.equal(prefsAllow(prefs, 'like'), false);
    assert.deepEqual(badgeTotal(2, 3), { dms: 2, activity: 3, total: 5 });
    assert.deepEqual(badgeTotal(-1, 1.9), { dms: 0, activity: 1, total: 1 });
  });

  it('puts the deep link and badge on each push kind', async () => {
    const [song] = songReadyPushMessages(['ExponentPushToken[abc12345]'], {
      title: 'Midnight Drive',
      songId: 'song-1',
      artistId: 'artist-1',
      notificationId: 'notice-1',
      badge: 6,
    });
    assert.equal(song?.badge, 6);
    assert.deepEqual(song?.data, {
      type: 'song_ready',
      songId: 'song-1',
      artistId: 'artist-1',
      notificationId: 'notice-1',
    });
    assert.deepEqual(pushData({ type: 'dm', conversationId: 'c1', messageId: 'm1' }), {
      type: 'dm',
      conversationId: 'c1',
      messageId: 'm1',
    });
    assert.deepEqual(pushData({ type: 'comment', songId: 'song-1', commentId: 'cmt-1', notificationId: 'n' }), {
      type: 'comment',
      songId: 'song-1',
      commentId: 'cmt-1',
      notificationId: 'n',
    });

    const sent: { badge: number; data: Record<string, string> }[] = [];
    setPushDeliveryForTests({
      prefs: async () => defaultPushPrefs(),
      claim: async () => true,
      tokens: async () => ['ExponentPushToken[abc12345]'],
      badge: async () => 4,
      send: async (_uid, messages) => {
        const first = messages[0];
        if (first) sent.push({ badge: first.badge, data: first.data });
      },
    });
    const delivered = await deliverUserPush({
      uid: 'owner',
      kind: 'follow',
      title: 'New follower',
      body: 'Someone followed you',
      data: { type: 'follow', notificationId: 'follow_owner_ada', profileUid: 'ada' },
    });
    assert.equal(delivered, true);
    assert.deepEqual(sent, [
      { badge: 4, data: { type: 'follow', notificationId: 'follow_owner_ada', profileUid: 'ada' } },
    ]);

    let blocked = false;
    setPushDeliveryForTests({
      prefs: async () => ({ ...defaultPushPrefs(), follow: false }),
      claim: async () => true,
      tokens: async () => ['ExponentPushToken[abc12345]'],
      badge: async () => 1,
      send: async () => {
        blocked = true;
      },
    });
    assert.equal(
      await deliverUserPush({
        uid: 'owner',
        kind: 'follow',
        title: 'New follower',
        body: 'Someone followed you',
        data: { type: 'follow', profileUid: 'ada' },
      }),
      false
    );
    assert.equal(blocked, false);
  });

  it('sends song_ready only to the song owner', async () => {
    const webhook = readFileSync(new URL('../lib/server/musicgptWebhook.ts', import.meta.url), 'utf8');
    const beat = readFileSync(new URL('../lib/server/beatFirst.ts', import.meta.url), 'utf8');
    assert.equal(webhook.includes('adminCreateArtistNewSongNotification'), false);
    assert.equal(beat.includes('adminCreateArtistNewSongNotification'), false);
    assert.equal(webhook.includes('artist_new_song'), false);
    assert.equal(beat.includes('artist_new_song'), false);
    assert.match(webhook, /userId: song\.ownerId/);
    assert.match(beat, /userId: song\.ownerId/);
    assert.match(webhook, /ownerId: song\.ownerId/);
    assert.match(beat, /ownerId: song\.ownerId/);

    const uids: string[] = [];
    setSongReadyPushForTests({
      tokens: async (uid) => {
        uids.push(uid);
        return [];
      },
      send: async () => ({ data: [] }),
      deleteToken: async () => {},
    });
    notifyOwnerSongReady({
      ownerId: 'owner-1',
      title: 'Midnight Drive',
      songId: 'song-1',
      artistId: 'artist-1',
      notificationId: 'notice-1',
    });
    await new Promise((resolve) => setTimeout(resolve, 30));
    assert.deepEqual(uids, ['owner-1']);
  });
});

describe('notification HTTP', () => {
  it('requires a bearer token and stores the five push prefs', async () => {
    const saved: { uid: string; prefs: ReturnType<typeof defaultPushPrefs> }[] = [];
    setNotificationHttpForTests({
      verifyToken: async () => ({ uid: 'alice' }),
      readPrefs: async () => ({ ...defaultPushPrefs(), dm: false }),
      writePrefs: async (uid, prefs) => {
        saved.push({ uid, prefs });
      },
    });
    const missing = await prefsGET(jsonRequest('https://streamstar.xyz/api/notifications/prefs', 'GET'));
    assert.equal(missing.status, 401);

    const loaded = await prefsGET(
      jsonRequest('https://streamstar.xyz/api/notifications/prefs', 'GET', undefined, bearer)
    );
    assert.equal(loaded.status, 200);
    assert.equal((await loaded.json()).dm, false);

    const partial = await prefsPOST(
      jsonRequest('https://streamstar.xyz/api/notifications/prefs', 'POST', { dm: false }, bearer)
    );
    assert.equal(partial.status, 400);

    const savedResponse = await prefsPOST(
      jsonRequest(
        'https://streamstar.xyz/api/notifications/prefs',
        'POST',
        { dm: false, follow: true, like: false, comment: true, songReady: true },
        bearer
      )
    );
    assert.equal(savedResponse.status, 200);
    assert.equal(saved[0]?.uid, 'alice');
    assert.equal(saved[0]?.prefs.like, false);
    assert.equal(saved[0]?.prefs.dm, false);
  });

  it('returns the badge total for the signed-in user', async () => {
    setNotificationHttpForTests({
      verifyToken: async () => ({ uid: 'alice' }),
      badge: async () => badgeTotal(2, 5),
    });
    const missing = await badgeGET(jsonRequest('https://streamstar.xyz/api/notifications/badge', 'GET'));
    assert.equal(missing.status, 401);
    const response = await badgeGET(
      jsonRequest('https://streamstar.xyz/api/notifications/badge', 'GET', undefined, bearer)
    );
    assert.deepEqual(await response.json(), { dms: 2, activity: 5, total: 7 });
  });

  it('writes push events for the token uid and rejects anything else', async () => {
    const written: Record<string, unknown>[] = [];
    const funnel: Record<string, unknown>[] = [];
    setFunnelStoreForTests({
      async create() {},
      async add(data) {
        funnel.push(data);
      },
    });
    setNotificationHttpForTests({
      verifyToken: async () => ({ uid: 'alice' }),
      writeEvent: async (_uid, event) => {
        written.push(event);
      },
    });
    const missing = await eventsPOST(
      jsonRequest('https://streamstar.xyz/api/notifications/events', 'POST', { event: 'push_open' })
    );
    assert.equal(missing.status, 401);
    const unknown = await eventsPOST(
      jsonRequest('https://streamstar.xyz/api/notifications/events', 'POST', { event: 'page_view' }, bearer)
    );
    assert.equal(unknown.status, 400);
    const extra = await eventsPOST(
      jsonRequest(
        'https://streamstar.xyz/api/notifications/events',
        'POST',
        { event: 'push_open', uid: 'bob' },
        bearer
      )
    );
    assert.equal(extra.status, 400);
    const badType = await eventsPOST(
      jsonRequest(
        'https://streamstar.xyz/api/notifications/events',
        'POST',
        { event: 'push_open', type: 'coin' },
        bearer
      )
    );
    assert.equal(badType.status, 400);
    const ok = await eventsPOST(
      jsonRequest(
        'https://streamstar.xyz/api/notifications/events',
        'POST',
        { event: 'push_opt_in', granted: true },
        bearer
      )
    );
    assert.equal(ok.status, 200);
    assert.equal(written[0]?.uid, 'alice');
    assert.equal(written[0]?.event, 'push_opt_in');
    assert.equal(written[0]?.granted, true);
    assert.equal(Object.hasOwn(written[0] ?? {}, 'uid'), true);
    await new Promise((resolve) => setTimeout(resolve, 30));
    assert.equal(funnel[0]?.event, 'push_opt_in');
    assert.equal(funnel[0]?.uid, 'alice');
    assert.equal(isFunnelEvent('push_open'), true);
    assert.equal(isClientFunnelEvent('push_open'), false);
    assert.equal(isClientFunnelEvent('push_opt_in'), false);
    assert.deepEqual(sanitizeFunnelProps({ granted: false, type: 'like', notificationId: 'n1', email: 'a@b.c' }), {
      granted: false,
      type: 'like',
      notificationId: 'n1',
    });
  });

  it('checks the DM sender, conversation, blocks, and DM toggle', async () => {
    const pushed: { uid: string; messageId: string }[] = [];
    setPushDmForTests({
      verifyToken: async () => ({ uid: 'alice' }),
      loadMessage: async (messageId) => {
        if (messageId === 'missing') return null;
        if (messageId === 'other') {
          return { conversationId: 'convo', senderId: 'bob', content: 'nope', deletedAt: null };
        }
        if (messageId === 'wrong-thread') {
          return { conversationId: 'else', senderId: 'alice', content: 'hi', deletedAt: null };
        }
        return { conversationId: 'convo', senderId: 'alice', content: 'hello there', deletedAt: null };
      },
      loadConversation: async () => ({ participants: ['alice', 'bob', 'cara'] }),
      blocked: async (recipient) => recipient === 'bob',
      dmEnabled: async (recipient) => recipient !== 'cara',
      deliver: async (uid, input) => {
        pushed.push({ uid, messageId: input.messageId });
      },
    });

    assert.equal(
      (await pushDmPOST(jsonRequest('https://streamstar.xyz/api/push/dm', 'POST', { conversationId: 'convo', messageId: 'm1' }))).status,
      401
    );
    assert.equal(
      (
        await pushDmPOST(
          jsonRequest('https://streamstar.xyz/api/push/dm', 'POST', { conversationId: 'convo' }, bearer)
        )
      ).status,
      400
    );
    assert.equal(
      (
        await pushDmPOST(
          jsonRequest(
            'https://streamstar.xyz/api/push/dm',
            'POST',
            { conversationId: 'convo', messageId: 'missing' },
            bearer
          )
        )
      ).status,
      404
    );
    assert.equal(
      (
        await pushDmPOST(
          jsonRequest(
            'https://streamstar.xyz/api/push/dm',
            'POST',
            { conversationId: 'convo', messageId: 'other' },
            bearer
          )
        )
      ).status,
      403
    );
    assert.equal(
      (
        await pushDmPOST(
          jsonRequest(
            'https://streamstar.xyz/api/push/dm',
            'POST',
            { conversationId: 'convo', messageId: 'wrong-thread' },
            bearer
          )
        )
      ).status,
      404
    );

    const ok = await pushDmPOST(
      jsonRequest(
        'https://streamstar.xyz/api/push/dm',
        'POST',
        { conversationId: 'convo', messageId: 'm1' },
        bearer
      )
    );
    assert.equal(ok.status, 200);
    const noneSent = pushed.length;
    assert.equal(noneSent, 0);
    assert.deepEqual(
      dmPushRecipients({
        participants: ['alice', 'bob', 'cara', 'bob'],
        senderUid: 'alice',
        blockedSender: new Set(['bob']),
        dmDisabled: new Set(['cara']),
      }),
      []
    );

    setPushDmForTests({
      verifyToken: async () => ({ uid: 'alice' }),
      loadMessage: async () => ({
        conversationId: 'convo',
        senderId: 'alice',
        content: 'hello there',
        deletedAt: null,
      }),
      loadConversation: async () => ({ participants: ['alice', 'bob', 'cara'] }),
      blocked: async (recipient) => recipient === 'bob',
      dmEnabled: async () => true,
      deliver: async (uid, input) => {
        pushed.push({ uid, messageId: input.messageId });
      },
    });
    const sent = await pushDmPOST(
      jsonRequest(
        'https://streamstar.xyz/api/push/dm',
        'POST',
        { conversationId: 'convo', messageId: 'm1' },
        bearer
      )
    );
    assert.equal(sent.status, 200);
    assert.deepEqual(pushed, [{ uid: 'cara', messageId: 'm1' }]);
    assert.equal(isLatestDmUnread({ readBy: ['alice'], deletedAt: null }, 'cara'), true);
    assert.equal(isLatestDmUnread({ readBy: ['alice', 'cara'], deletedAt: null }, 'cara'), false);
  });

  it('rejects a caller who is not a participant', async () => {
    setPushDmForTests({
      verifyToken: async () => ({ uid: 'alice' }),
      loadMessage: async () => ({
        conversationId: 'convo',
        senderId: 'alice',
        content: 'hi',
        deletedAt: null,
      }),
      loadConversation: async () => ({ participants: ['bob', 'cara'] }),
      blocked: async () => false,
      dmEnabled: async () => true,
      deliver: async () => {},
    });
    const response = await pushDmPOST(
      jsonRequest(
        'https://streamstar.xyz/api/push/dm',
        'POST',
        { conversationId: 'convo', messageId: 'm1' },
        bearer
      )
    );
    assert.equal(response.status, 403);
  });

  it('skips a DM when the sender has blocked the recipient', async () => {
    const pushed: string[] = [];
    setPushDmForTests({
      verifyToken: async () => ({ uid: 'alice' }),
      loadMessage: async () => ({
        conversationId: 'convo',
        senderId: 'alice',
        content: 'hello there',
        deletedAt: null,
      }),
      loadConversation: async () => ({ participants: ['alice', 'bob', 'cara'] }),
      blocked: async (listOwner, other) => listOwner === 'alice' && other === 'cara',
      dmEnabled: async () => true,
      deliver: async (uid) => {
        pushed.push(uid);
      },
    });
    const response = await pushDmPOST(
      jsonRequest(
        'https://streamstar.xyz/api/push/dm',
        'POST',
        { conversationId: 'convo', messageId: 'm1' },
        bearer
      )
    );
    assert.equal(response.status, 200);
    assert.deepEqual(pushed, ['bob']);
  });

  it('passes the token uid into follow, like, and comment verification', async () => {
    const calls: string[] = [];
    setNotificationHttpForTests({
      verifyToken: async () => ({ uid: 'alice' }),
      follow: async (uid, followId) => {
        calls.push(`follow:${uid}:${followId}`);
        return { notified: true };
      },
      like: async (uid, songId) => {
        calls.push(`like:${uid}:${songId}`);
        return { notified: false };
      },
      comment: async (uid, commentId) => {
        calls.push(`comment:${uid}:${commentId}`);
        return { notified: true };
      },
    });
    assert.equal(
      (await followPOST(jsonRequest('https://streamstar.xyz/api/notifications/follow', 'POST', { followId: 'follow-1' }))).status,
      401
    );
    assert.equal(
      (
        await followPOST(
          jsonRequest(
            'https://streamstar.xyz/api/notifications/follow',
            'POST',
            { followId: 'follow-1', artistId: 'artist-1' },
            bearer
          )
        )
      ).status,
      400
    );
    const follow = await followPOST(
      jsonRequest('https://streamstar.xyz/api/notifications/follow', 'POST', { followId: 'follow-1' }, bearer)
    );
    assert.equal((await follow.json()).notified, true);
    const like = await likePOST(
      jsonRequest('https://streamstar.xyz/api/notifications/like', 'POST', { songId: 'song-1' }, bearer)
    );
    assert.equal((await like.json()).notified, false);
    const comment = await commentPOST(
      jsonRequest('https://streamstar.xyz/api/notifications/comment', 'POST', { commentId: 'cmt-1' }, bearer)
    );
    assert.equal(comment.status, 200);
    assert.deepEqual(calls, ['follow:alice:follow-1', 'like:alice:song-1', 'comment:alice:cmt-1']);
    assert.equal(followNoticeId('follow-1'), 'follow_follow-1');
    assert.equal(commentNoticeId('cmt-1'), 'comment_cmt-1');
  });
});

function noticeMemory() {
  const tables = new Map<string, Map<string, Record<string, unknown>>>();
  function rows(name: string) {
    let table = tables.get(name);
    if (!table) {
      table = new Map();
      tables.set(name, table);
    }
    return table;
  }
  function ref(name: string, id: string) {
    return {
      id,
      async get() {
        const data = rows(name).get(id);
        return {
          exists: data !== undefined,
          data: () => (data ? { ...data } : undefined),
          get(field: string) {
            return data?.[field];
          },
        };
      },
      set(data: Record<string, unknown>) {
        rows(name).set(id, { ...data });
      },
    };
  }
  return {
    rows,
    db: {
      collection(name: string) {
        return { doc: (id: string) => ref(name, id) };
      },
      async runTransaction<T>(
        fn: (tx: {
          get: (target: ReturnType<typeof ref>) => Promise<Awaited<ReturnType<ReturnType<typeof ref>['get']>>>;
          set: (target: ReturnType<typeof ref>, data: Record<string, unknown>) => void;
        }) => Promise<T>
      ) {
        return fn({
          get: (target) => target.get(),
          set: (target, data) => target.set(data),
        });
      },
    },
  };
}

describe('follow and comment retry dedupe', () => {
  it('creates one follow notice and does not push again for the same followId', async () => {
    const memory = noticeMemory();
    memory.rows('follows').set('follow-1', { followerId: 'alice', artistId: 'artist-1' });
    memory.rows('artists').set('artist-1', { ownerId: 'owner' });
    setAdminDbForTests(memory.db);
    const pushes: string[] = [];
    setPushDeliveryForTests({
      prefs: async () => defaultPushPrefs(),
      claim: async () => true,
      tokens: async () => ['ExponentPushToken[abc12345]'],
      badge: async () => 1,
      send: async (uid) => {
        pushes.push(uid);
      },
    });

    const first = await notifyFollow('alice', 'follow-1');
    const second = await notifyFollow('alice', 'follow-1');
    assert.deepEqual(
      [first, second],
      [
        { notified: true },
        { notified: false },
      ]
    );
    assert.equal(memory.rows('notifications').size, 1);
    assert.equal(memory.rows('notifications').get('follow_follow-1')?.userId, 'owner');
    assert.deepEqual(pushes, ['owner']);

    await assert.rejects(
      () => notifyFollow('bob', 'follow-1'),
      (error: unknown) => error instanceof HttpError && error.status === 403
    );
    await assert.rejects(
      () => notifyFollow('alice', 'missing'),
      (error: unknown) => error instanceof HttpError && error.status === 404
    );
    assert.equal(memory.rows('notifications').size, 1);
    assert.deepEqual(pushes, ['owner']);
  });

  it('creates one comment notice and does not push again for the same commentId', async () => {
    const memory = noticeMemory();
    memory.rows('comments').set('cmt-1', {
      authorId: 'alice',
      targetType: 'song',
      targetId: 'song-1',
      parentCommentId: null,
    });
    memory.rows('songs').set('song-1', { ownerId: 'owner' });
    memory.rows('notifications').set('comment_cmt-1', {
      id: 'comment_cmt-1',
      userId: 'owner',
      type: 'comment',
      read: true,
    });
    setAdminDbForTests(memory.db);
    const pushes: string[] = [];
    setPushDeliveryForTests({
      prefs: async () => defaultPushPrefs(),
      claim: async () => true,
      tokens: async () => ['ExponentPushToken[abc12345]'],
      badge: async () => 1,
      send: async (uid) => {
        pushes.push(uid);
      },
    });

    const retry = await notifyComment('alice', 'cmt-1');
    assert.deepEqual(retry, { notified: false });
    assert.equal(memory.rows('notifications').size, 1);
    assert.equal(memory.rows('notifications').get('comment_cmt-1')?.read, true);
    assert.deepEqual(pushes, []);

    memory.rows('notifications').delete('comment_cmt-1');
    const created = await notifyComment('alice', 'cmt-1');
    const again = await notifyComment('alice', 'cmt-1');
    assert.deepEqual(created, { notified: true });
    assert.deepEqual(again, { notified: false });
    assert.equal(memory.rows('notifications').size, 1);
    assert.equal(memory.rows('notifications').get('comment_cmt-1')?.userId, 'owner');
    assert.equal(memory.rows('notifications').get('comment_cmt-1')?.commentId, 'cmt-1');
    assert.deepEqual(pushes, ['owner']);

    await assert.rejects(
      () => notifyComment('bob', 'cmt-1'),
      (error: unknown) => error instanceof HttpError && error.status === 403
    );
    await assert.rejects(
      () => notifyComment('alice', 'missing'),
      (error: unknown) => error instanceof HttpError && error.status === 404
    );
    assert.deepEqual(pushes, ['owner']);
  });
});

describe('comment list empty copy', () => {
  it('says the comment was deleted only when that comment was the only one', () => {
    assert.equal(
      commentListEmptyCopy({ liveVisible: 0, removedTheOnlyLiveComment: true }),
      DELETED_ONLY_COMMENT
    );
    assert.equal(DELETED_ONLY_COMMENT, 'That comment was deleted.');
    assert.equal(
      commentListEmptyCopy({ liveVisible: 0, removedTheOnlyLiveComment: false }),
      NO_COMMENTS
    );
    assert.equal(
      commentListEmptyCopy({ liveVisible: 2, removedTheOnlyLiveComment: true }),
      null
    );
  });
});

describe('activity indexes', () => {
  it('indexes notifications by userId and createdAt, including the unread filter', () => {
    const indexes = JSON.parse(
      readFileSync(new URL('../firestore.indexes.json', import.meta.url), 'utf8')
    ) as {
      indexes: { collectionGroup: string; fields: { fieldPath: string; order: string }[] }[];
    };
    const notes = indexes.indexes.filter((index) => index.collectionGroup === 'notifications');
    const fieldsOf = (wanted: string[]) =>
      notes.some(
        (index) =>
          index.fields.length === wanted.length &&
          index.fields.every((field, i) => `${field.fieldPath} ${field.order}` === wanted[i])
      );
    assert.equal(
      fieldsOf(['userId ASCENDING', 'createdAt DESCENDING']),
      true
    );
    assert.equal(
      fieldsOf(['userId ASCENDING', 'read ASCENDING', 'createdAt DESCENDING']),
      true
    );
    assert.equal(
      fieldsOf(['userId ASCENDING', 'read ASCENDING', 'deletedAt ASCENDING']),
      false
    );
    const inbox = readFileSync(new URL('../lib/services/notifications.ts', import.meta.url), 'utf8');
    assert.match(inbox, /where\('userId', '==', userId\)/);
    assert.match(inbox, /where\('read', '==', false\)/);
    assert.match(inbox, /orderBy\('createdAt', 'desc'\)/);
    assert.equal(inbox.includes("orderBy('updatedAt'"), false);
  });
});

describe('notice copy', () => {
  it('names the fan and the artist, groups likes, and clips comment and DM text', () => {
    assert.equal(followNoticeText('Ada', 'Nova'), 'Ada followed Nova');
    assert.equal(followNoticeText('  ', 'Nova'), `${LISTENER_NAME} followed Nova`);
    assert.equal(likeNoticeText({ name: 'Ada', songTitle: 'Night Drive', actorCount: 1 }), 'Ada liked Night Drive');
    assert.equal(
      likeNoticeText({ name: null, songTitle: 'Night Drive', actorCount: 2 }),
      `${LISTENER_NAME} and 1 other liked Night Drive`
    );
    assert.equal(
      likeNoticeText({ name: 'Ada', songTitle: 'Night Drive', actorCount: 4 }),
      'Ada and 3 others liked Night Drive'
    );
    assert.equal(commentNoticeText('Ada', 'Night Drive'), 'Ada commented on Night Drive');
    assert.equal(commentNoticeBody('a'.repeat(80)), 'a'.repeat(80));
    assert.equal(commentNoticeBody('a'.repeat(81)), `${'a'.repeat(80)}…`);
    assert.equal(dmPushTitle(null), LISTENER_NAME);
    assert.equal(dmPushTitle('Ada'), 'Ada');
    assert.equal(dmPushBody('b'.repeat(101)), `${'b'.repeat(100)}…`);
    assert.equal(dmPushBody('hello'), 'hello');
    assert.equal(
      noticeTitle({
        type: 'follow',
        actorNames: ['Ada'],
        artistName: 'Nova',
      }),
      'Ada followed Nova'
    );
    assert.equal(noticePath({ type: 'follow', profileUid: 'fan-1' }), '/users/fan-1');
    assert.equal(noticePath({ type: 'comment', artistId: 'artist-1' }), '/artists/artist-1');
    assert.equal(noticePath({ type: 'like', songId: 'song-1' }), '/songs/song-1');
    assert.equal(noticePath({ type: 'comment', songId: 'song-1', artistId: 'artist-1' }), '/songs/song-1');
  });
});

describe('blocks and re-likes', () => {
  function pushHarness() {
    const pushes: string[] = [];
    setPushDeliveryForTests({
      prefs: async () => defaultPushPrefs(),
      claim: async () => true,
      tokens: async () => ['ExponentPushToken[abc12345]'],
      badge: async () => 1,
      send: async (uid) => {
        pushes.push(uid);
      },
    });
    return pushes;
  }

  it('skips follow, like, and comment notices when either person blocked the other', async () => {
    const cases = [
      { blocker: 'alice', blocked: 'owner' },
      { blocker: 'owner', blocked: 'alice' },
    ];
    for (const direction of cases) {
      const memory = noticeMemory();
      memory.rows('follows').set('follow-1', { followerId: 'alice', artistId: 'artist-1' });
      memory.rows('artists').set('artist-1', { ownerId: 'owner', name: 'Nova' });
      memory.rows('users').set('alice', { displayName: 'Ada' });
      memory.rows('songs').set('song-1', { ownerId: 'owner', title: 'Night Drive', artistId: 'artist-1' });
      memory.rows('likes').set('alice_song-1', { userId: 'alice', songId: 'song-1' });
      memory.rows('comments').set('cmt-1', {
        authorId: 'alice',
        targetType: 'song',
        targetId: 'song-1',
        content: 'hello there',
      });
      memory.rows('blocks').set(direction.blocker, { blockedUids: [direction.blocked] });
      setAdminDbForTests(memory.db);
      const pushes = pushHarness();

      assert.deepEqual(await notifyFollow('alice', 'follow-1'), { notified: false });
      assert.deepEqual(await notifyLike('alice', 'song-1'), { notified: false });
      assert.deepEqual(await notifyComment('alice', 'cmt-1'), { notified: false });
      assert.equal(memory.rows('notifications').size, 0);
      assert.deepEqual(pushes, []);
    }
  });

  it('does not raise the like count when the same person likes again', async () => {
    const memory = noticeMemory();
    memory.rows('songs').set('song-1', {
      ownerId: 'owner',
      title: 'Night Drive',
      artistId: 'artist-1',
      coverPosterUrl: 'https://cdn.example/cover.jpg',
    });
    memory.rows('likes').set('alice_song-1', { userId: 'alice', songId: 'song-1' });
    memory.rows('likes').set('bea_song-1', { userId: 'bea', songId: 'song-1' });
    memory.rows('users').set('alice', { displayName: 'Ada', photoURL: 'https://cdn.example/ada.jpg' });
    memory.rows('users').set('bea', { displayName: 'Bea' });
    setAdminDbForTests(memory.db);
    const pushes = pushHarness();

    assert.deepEqual(await notifyLike('alice', 'song-1'), { notified: true });
    assert.deepEqual(await notifyLike('alice', 'song-1'), { notified: false });
    const once = memory.rows('notifications').get('like_owner_song-1');
    assert.equal(once?.actorCount, 1);
    assert.deepEqual(once?.countedActorUids, ['alice']);
    assert.deepEqual(once?.actorNames, ['Ada']);
    assert.equal(once?.actorPhotoURL, 'https://cdn.example/ada.jpg');
    assert.equal(once?.songTitle, 'Night Drive');
    assert.equal(once?.songCoverUrl, 'https://cdn.example/cover.jpg');
    assert.equal(once?.artistId, 'artist-1');
    assert.ok(once?.updatedAt);
    const firstCreatedAt = once?.createdAt;

    assert.deepEqual(await notifyLike('bea', 'song-1'), { notified: true });
    const floated = memory.rows('notifications').get('like_owner_song-1');
    assert.notEqual(floated?.createdAt, firstCreatedAt);
    const floatedCreatedAt = floated?.createdAt;
    assert.deepEqual(await notifyLike('alice', 'song-1'), { notified: false });
    const grouped = memory.rows('notifications').get('like_owner_song-1');
    assert.equal(grouped?.createdAt, floatedCreatedAt);
    assert.equal(grouped?.actorCount, 2);
    assert.deepEqual(grouped?.actorUids, ['alice', 'bea']);
    assert.deepEqual(grouped?.actorNames, ['Ada', 'Bea']);
    assert.deepEqual(grouped?.countedActorUids, ['alice', 'bea']);
    assert.equal(memory.rows('notifications').size, 1);
    assert.deepEqual(pushes, ['owner', 'owner']);
  });

  it('puts artistId on an artist comment push so iOS can open the artist', async () => {
    const memory = noticeMemory();
    memory.rows('artists').set('artist-1', { ownerId: 'owner', name: 'Nova' });
    memory.rows('comments').set('cmt-a', {
      authorId: 'alice',
      targetType: 'artist',
      targetId: 'artist-1',
      content: 'nice set',
    });
    memory.rows('users').set('alice', { displayName: 'Ada' });
    setAdminDbForTests(memory.db);
    const sent: Record<string, string>[] = [];
    setPushDeliveryForTests({
      prefs: async () => defaultPushPrefs(),
      claim: async () => true,
      tokens: async () => ['ExponentPushToken[abc12345]'],
      badge: async () => 1,
      send: async (_uid, messages) => {
        const data = messages[0]?.data;
        if (data) sent.push(data);
      },
    });
    assert.deepEqual(await notifyComment('alice', 'cmt-a'), { notified: true });
    assert.equal(sent[0]?.type, 'comment');
    assert.equal(sent[0]?.artistId, 'artist-1');
    assert.equal(sent[0]?.commentId, 'cmt-a');
    assert.equal(sent[0]?.songId, undefined);
  });
});

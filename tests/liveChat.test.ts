import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { NextRequest } from 'next/server';
import { GET as authorsGet } from '../app/api/chat/authors/route';
import { POST as sendPost } from '../app/api/chat/send/route';
import { GET as pinnedGet } from '../app/api/cron/home-pinned/route';
import {
  LIVE_CHAT_FAIL_COPY,
  LIVE_CHAT_HIDE_AT,
  LIVE_CHAT_PER_MINUTE,
  LIVE_CHAT_SEND_ERROR,
  decideLike,
  decideRemove,
  decideReport,
  decideSend,
  hiddenAuthorIds,
  liveChatEnabled,
  liveChatFallbackOn,
  messageVisible,
  presenceAllowed,
  rankTopSongs,
  replyInsert,
  visibleViewerCount,
} from '../lib/liveChat/decide';

const blockedWord = ['f', 'u', 'c', 'k'].join('');

describe('live chat send cap', () => {
  it('allows 30 messages in a minute and rejects the next with a generic error', () => {
    const now = 1_700_000_000_000;
    let stamps: number[] = [];
    for (let i = 0; i < LIVE_CHAT_PER_MINUTE; i += 1) {
      const decision = decideSend({
        text: `hello ${i}`,
        now: now + i * 1000,
        stamps,
        reply: null,
        replyRequested: false,
      });
      assert.equal(decision.ok, true);
      if (decision.ok) stamps = decision.stamps;
    }
    const blocked = decideSend({
      text: 'one more',
      now: now + 31_000,
      stamps,
      reply: null,
      replyRequested: false,
    });
    assert.deepEqual(blocked, { ok: false, status: 429, error: LIVE_CHAT_SEND_ERROR });
    const body = JSON.stringify(blocked).toLowerCase();
    assert.equal(body.includes('rate'), false);
    assert.equal(body.includes('30'), false);
    assert.equal(body.includes('minute'), false);
    assert.equal(LIVE_CHAT_FAIL_COPY.toLowerCase().includes('rate'), false);

    const later = decideSend({
      text: 'after the window',
      now: now + 61_000,
      stamps,
      reply: null,
      replyRequested: false,
    });
    assert.equal(later.ok, true);
  });
});

describe('live chat blocklist', () => {
  it('rejects a blocked word and does not echo it', () => {
    const decision = decideSend({
      text: `say ${blockedWord} please`,
      now: 0,
      stamps: [],
      reply: null,
      replyRequested: false,
    });
    assert.equal(decision.ok, false);
    if (!decision.ok) {
      assert.equal(decision.status, 400);
      assert.equal(decision.error, 'objectionable_content');
      assert.equal(JSON.stringify(decision).toLowerCase().includes(blockedWord), false);
    }
  });

  it('allows an allowlisted word', () => {
    const decision = decideSend({
      text: 'spicy cocktail in Niger',
      now: 0,
      stamps: [],
      reply: null,
      replyRequested: false,
    });
    assert.equal(decision.ok, true);
  });
});

describe('live chat report auto-hide', () => {
  it('hides on the third distinct report and ignores a duplicate', () => {
    let reportCount = 0;
    let hidden = false;
    for (let i = 1; i < LIVE_CHAT_HIDE_AT; i += 1) {
      const decision = decideReport({
        authorId: 'author',
        reporterUid: `user-${i}`,
        reportCount,
        already: false,
        hidden,
        exists: true,
        reason: 'spam_scam',
      });
      assert.equal(decision.ok, true);
      if (decision.ok) {
        reportCount = decision.reportCount;
        hidden = decision.hidden;
        assert.equal(hidden, false);
      }
    }
    const third = decideReport({
      authorId: 'author',
      reporterUid: 'user-3',
      reportCount,
      already: false,
      hidden,
      exists: true,
      reason: 'hate_harassment',
    });
    assert.equal(third.ok, true);
    if (third.ok) {
      assert.equal(third.hidden, true);
      assert.equal(third.reportCount, 3);
      reportCount = third.reportCount;
      hidden = third.hidden;
    }
    const duplicate = decideReport({
      authorId: 'author',
      reporterUid: 'user-3',
      reportCount,
      already: true,
      hidden,
      exists: true,
      reason: 'spam_scam',
    });
    assert.equal(duplicate.ok, true);
    if (duplicate.ok) {
      assert.equal(duplicate.duplicate, true);
      assert.equal(duplicate.reportCount, 3);
    }
  });

  it('does not let the author report their own message', () => {
    const decision = decideReport({
      authorId: 'author',
      reporterUid: 'author',
      reportCount: 0,
      already: false,
      hidden: false,
      exists: true,
      reason: 'other',
    });
    assert.equal(decision.ok, false);
  });
});

describe('live chat likes', () => {
  it('increments, decrements, and does not go below zero', () => {
    const liked = decideLike({
      exists: true,
      hidden: false,
      likeCount: 0,
      hasLike: false,
      liked: true,
    });
    assert.deepEqual(liked, { ok: true, likeCount: 1, liked: true, changed: true });
    const again = decideLike({
      exists: true,
      hidden: false,
      likeCount: 1,
      hasLike: true,
      liked: true,
    });
    assert.deepEqual(again, { ok: true, likeCount: 1, liked: true, changed: false });
    const cleared = decideLike({
      exists: true,
      hidden: false,
      likeCount: 1,
      hasLike: true,
      liked: false,
    });
    assert.deepEqual(cleared, { ok: true, likeCount: 0, liked: false, changed: true });
    const floor = decideLike({
      exists: true,
      hidden: false,
      likeCount: 0,
      hasLike: true,
      liked: false,
    });
    assert.equal(floor.ok, true);
    if (floor.ok) assert.equal(floor.likeCount, 0);
  });

  it('rejects a like on a removed message', () => {
    const decision = decideLike({
      exists: true,
      hidden: true,
      likeCount: 2,
      hasLike: false,
      liked: true,
    });
    assert.deepEqual(decision, { ok: false, status: 404, error: 'Not found' });
  });
});

describe('live chat admin removal and blocks', () => {
  it('only an admin can remove, and a missing message is not found', () => {
    assert.deepEqual(decideRemove({ isAdmin: false, exists: true }), {
      ok: false,
      status: 404,
      error: 'Not found',
    });
    assert.equal(decideRemove({ isAdmin: true, exists: true }).ok, true);
    assert.equal(decideRemove({ isAdmin: true, exists: false }).ok, false);
  });

  it('hides authors blocked in either direction', () => {
    const hidden = new Set(hiddenAuthorIds(['bob'], ['ada', 'bob']));
    assert.deepEqual([...hidden], ['bob', 'ada']);
    assert.equal(messageVisible({ authorId: 'bob', hidden: false }, hidden), false);
    assert.equal(messageVisible({ authorId: 'cara', hidden: false }, hidden), true);
    assert.equal(messageVisible({ authorId: 'cara', hidden: true }, hidden), false);
  });
});

describe('live chat flag, viewers, and pins', () => {
  it('hides the viewer count under 5 and gates presence off production', () => {
    assert.equal(visibleViewerCount(4), null);
    assert.equal(visibleViewerCount(5), 5);
    assert.equal(presenceAllowed('stream-dev'), true);
    assert.equal(presenceAllowed('stream-prod-864df'), false);
    assert.equal(liveChatEnabled(false, true), false);
    assert.equal(liveChatEnabled(true, false), true);
    assert.equal(liveChatEnabled(undefined, false), false);
    assert.equal(liveChatFallbackOn({ vercelEnv: 'production' }), false);
    assert.equal(liveChatFallbackOn({ vercelEnv: 'preview' }), true);
    assert.equal(liveChatFallbackOn({ explicit: 'true', vercelEnv: 'production' }), true);
  });

  it('ranks songs by plays and inserts an @name reply', () => {
    assert.deepEqual(
      rankTopSongs([{ songId: 'a' }, { songId: 'b' }, { songId: 'a' }, { songId: 'c' }], 2),
      ['a', 'b']
    );
    assert.equal(replyInsert('mara.wav'), '@mara.wav ');
  });
});

describe('live chat routes', () => {
  it('returns no author faces when the lookup has no usable ids', async () => {
    const response = await authorsGet(
      new NextRequest('https://streamstar.xyz/api/chat/authors?ids=../x,')
    );
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { authors: {} });
  });

  it('requires auth to send', async () => {
    const response = await sendPost(
      new NextRequest('https://streamstar.xyz/api/chat/send', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text: 'hello' }),
      })
    );
    assert.equal(response.status, 401);
  });

  it('rejects the pinned cron without the cron secret', async () => {
    const previous = process.env.CRON_SECRET;
    delete process.env.CRON_SECRET;
    try {
      const response = await pinnedGet(
        new NextRequest('https://streamstar.xyz/api/cron/home-pinned')
      );
      assert.equal(response.status, 401);
    } finally {
      if (previous === undefined) delete process.env.CRON_SECRET;
      else process.env.CRON_SECRET = previous;
    }
  });
});

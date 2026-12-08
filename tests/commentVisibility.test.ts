import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { REPORT_REASONS as SERVER_REASONS } from '../lib/server/reports';
import {
  BLOCK_FAILED_COPY,
  REPORT_FAILED_COPY,
  REPORT_THANKS,
  REPORTED_COMMENTS_MAX,
  blockConfirmCopy,
  commentFocusAfterHide,
  commentMenuShowsModeration,
  commentMoreOptionsLabel,
  isHiddenComment,
  loadReportedCommentIds,
  readReportedCommentIds,
  rememberReportedComment,
  reportFailureCopy,
  reportedCommentsStorageKey,
  safetyErrorAfter,
  saveReportedCommentIds,
  visibleThread,
  writeReportedCommentIds,
} from '../lib/comments/visibility';
import { blockTargetAllowed, blockedCreatorIds, nextBlockedUids } from '../lib/safety/blockList';
import { REPORT_REASONS, buildReportPayload } from '../lib/safety/reportPayload';

const ada = { id: 'c-ada', authorId: 'ada', deleted: false, replyCount: 1 };
const ben = { id: 'c-ben', authorId: 'ben', deleted: false, replyCount: 0 };
const benReply = { id: 'r-ben', authorId: 'ben', deleted: false };
const adaReply = { id: 'r-ada', authorId: 'ada', deleted: false };
const tombstone = { id: 'c-gone', authorId: '', deleted: true, replyCount: 1 };

describe('comment visibility', () => {
  it('hides a reported comment and a blocked author, including their replies', () => {
    const blocked = new Set(['ben']);
    const reported = new Set(['c-ada']);
    assert.equal(isHiddenComment(ada, blocked, reported), true);
    assert.equal(isHiddenComment(ben, blocked, new Set()), true);
    assert.equal(isHiddenComment(ada, blocked, new Set()), false);
    assert.equal(visibleThread(ada, [benReply], true, blocked, reported, 1), null);
    const benThread = visibleThread(ben, [adaReply], true, blocked, new Set(), 0);
    assert.equal(benThread, null);
  });

  it('keeps a parent and drops only the hidden replies', () => {
    const thread = visibleThread(ada, [benReply, adaReply], true, new Set(['ben']), new Set(), 1);
    assert.ok(thread);
    assert.deepEqual(
      thread?.replies.map(reply => reply.id),
      ['r-ada']
    );
  });

  it('drops a deleted parent once its visible replies are gone', () => {
    const pending = visibleThread(tombstone, [], false, new Set(['ben']), new Set(), 1);
    assert.equal(pending?.comment.id, 'c-gone');
    const loaded = visibleThread(tombstone, [benReply], true, new Set(['ben']), new Set(), 1);
    assert.equal(loaded, null);
    const kept = visibleThread(tombstone, [adaReply, benReply], true, new Set(['ben']), new Set(), 1);
    assert.deepEqual(
      kept?.replies.map(reply => reply.id),
      ['r-ada']
    );
    assert.equal(visibleThread(tombstone, [], true, new Set(), new Set(), 0), null);
  });

  it('does not hide a deleted tombstone just because its author was blocked', () => {
    const deletedByBen = { id: 'c-old', authorId: 'ben', deleted: true };
    assert.equal(isHiddenComment(deletedByBen, new Set(['ben']), new Set()), false);
    assert.ok(visibleThread(deletedByBen, [adaReply], true, new Set(['ben']), new Set(), 1));
  });

  it('shows the menu on someone else, and on every live comment when signed out', () => {
    assert.equal(commentMenuShowsModeration(null, 'ada', false), true);
    assert.equal(commentMenuShowsModeration(null, 'ada', true), false);
    assert.equal(commentMenuShowsModeration('me', 'me', false), false);
    assert.equal(commentMenuShowsModeration('me', 'ada', true), false);
    assert.equal(commentMenuShowsModeration('me', 'ada', false), true);
    assert.equal(commentMenuShowsModeration('me', '', false), false);
  });

  it('moves focus to the next comment, then the previous, then the heading', () => {
    assert.deepEqual(commentFocusAfterHide('b', ['a', 'b', 'c'], ['a', 'c']), { commentId: 'c' });
    assert.deepEqual(commentFocusAfterHide('c', ['a', 'b', 'c'], ['a', 'b']), { commentId: 'b' });
    assert.deepEqual(commentFocusAfterHide('only', ['only'], []), { container: true });
    assert.deepEqual(commentFocusAfterHide('gone', ['a'], ['a']), { commentId: 'a' });
  });

  it('skips replies hidden with a reported parent and focuses the comment below', () => {
    const before = ['parent', 'reply-1', 'reply-2', 'below', 'later'];
    const after = ['below', 'later'];
    assert.deepEqual(commentFocusAfterHide('parent', before, after), { commentId: 'below' });
    assert.deepEqual(commentFocusAfterHide('later', before, ['parent', 'reply-1']), {
      commentId: 'reply-1',
    });
  });
});

describe('report and block copy', () => {
  it('uses the iOS block confirmation and the author in the more-options label', () => {
    assert.equal(blockConfirmCopy('Ada'), "Block Ada? You won't see their comments.");
    assert.equal(blockConfirmCopy('  '), "Block this person? You won't see their comments.");
    assert.equal(commentMoreOptionsLabel('Ada'), 'More options for comment by Ada');
    assert.equal(commentMoreOptionsLabel(null), 'More options');
    assert.equal(REPORT_THANKS, "Thanks. We'll review this within 24 hours.");
  });

  it('clears report and block errors on the next action or dismiss', () => {
    for (const action of [
      'dismiss',
      'open-menu',
      'choose-reason',
      'edit-note',
      'submit-report',
      'confirm-block',
    ] as const) {
      assert.equal(safetyErrorAfter(action), null);
    }
    assert.equal(safetyErrorAfter('report-failed'), REPORT_FAILED_COPY);
    assert.equal(safetyErrorAfter('block-failed'), BLOCK_FAILED_COPY);
    assert.equal(reportFailureCopy(429), "You've sent a lot of reports. Try again in a bit.");
    assert.equal(reportFailureCopy(500), REPORT_FAILED_COPY);
    assert.equal(reportFailureCopy(undefined), REPORT_FAILED_COPY);
  });
});

describe('reported comment ids', () => {
  it('round-trips the iOS storage key and keeps the newest 500 ids', () => {
    assert.equal(reportedCommentsStorageKey('uid-1'), 'streamstar.reportedComments.uid-1');
    const ids = Array.from({ length: REPORTED_COMMENTS_MAX + 2 }, (_, index) => `c${index}`);
    const stored = writeReportedCommentIds(['c0', 'c0', '', ids[10]]);
    const parsed = readReportedCommentIds(stored);
    assert.deepEqual(parsed, ['c0', 'c10']);
    const remembered = rememberReportedComment(ids, 'fresh');
    assert.equal(remembered.length, REPORTED_COMMENTS_MAX);
    assert.equal(remembered[remembered.length - 1], 'fresh');
    assert.equal(remembered.includes('c0'), false);
    assert.deepEqual(readReportedCommentIds('nope'), []);
    assert.deepEqual(readReportedCommentIds(JSON.stringify({ id: 'c1' })), []);

    const memory = new Map<string, string>();
    const storage = {
      getItem: (key: string) => memory.get(key) ?? null,
      setItem: (key: string, value: string) => {
        memory.set(key, value);
      },
    };
    saveReportedCommentIds(storage, 'uid-1', ['c1', 'c2']);
    assert.deepEqual(loadReportedCommentIds(storage, 'uid-1'), ['c1', 'c2']);
    assert.deepEqual(loadReportedCommentIds(storage, ''), []);
  });
});

describe('block list', () => {
  it('reads unique ids and refuses to block yourself', () => {
    assert.deepEqual(blockedCreatorIds({ blockedUids: ['ada', '', 'ada', 4, 'ben'] }), ['ada', 'ben']);
    assert.deepEqual(blockedCreatorIds(null), []);
    assert.equal(blockTargetAllowed('me', 'ada'), true);
    assert.equal(blockTargetAllowed('me', 'me'), false);
    assert.equal(blockTargetAllowed('', 'ada'), false);
    assert.deepEqual(nextBlockedUids(['ada'], 'ben', 'block'), ['ada', 'ben']);
    assert.deepEqual(nextBlockedUids(['ada', 'ben'], 'ben', 'block'), ['ada', 'ben']);
    assert.deepEqual(nextBlockedUids(['ada', 'ben', ''], 'ben', 'unblock'), ['ada']);
  });
});

describe('report payload', () => {
  it('matches the iOS reason ids and the comment body shape', () => {
    assert.deepEqual(
      REPORT_REASONS.map(reason => reason.id),
      [...SERVER_REASONS]
    );
    const song = buildReportPayload({
      targetType: 'comment',
      songId: ' song-1 ',
      commentId: ' comment-1 ',
      reason: 'hate_harassment',
      note: '  spam  ',
    });
    assert.deepEqual(song, {
      targetType: 'comment',
      songId: 'song-1',
      commentId: 'comment-1',
      reason: 'hate_harassment',
      note: 'spam',
    });
    assert.equal(Object.hasOwn(song, 'targetId'), false);
    assert.equal(Object.hasOwn(song, 'artistId'), false);

    const artist = buildReportPayload({
      targetType: 'comment',
      artistId: 'artist-1',
      commentId: 'comment-2',
      reason: 'other',
      note: '   ',
    });
    assert.deepEqual(artist, {
      targetType: 'comment',
      artistId: 'artist-1',
      commentId: 'comment-2',
      reason: 'other',
    });
    assert.equal(Object.hasOwn(artist, 'songId'), false);
    assert.equal(Object.hasOwn(artist, 'note'), false);
  });
});

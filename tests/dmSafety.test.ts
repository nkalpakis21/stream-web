import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { REPORT_REASONS } from '../lib/safety/reportPayload';
import {
  DM_BLOCK_BODY,
  DM_BLOCK_FAILED,
  DM_BLOCK_TITLE,
  DM_CANT_MESSAGE,
  DM_CONVERSATION_UNAVAILABLE,
  DM_REPORT_FAILED,
  DM_REPORT_REASONS,
  DM_REPORT_TITLE,
  REPORT_THANKS,
  directPairBlocked,
  dmMessageReportDocument,
  dmNavLabel,
  dmReportInputError,
  formatUnreadBadge,
  isDmSendBlockedByRules,
  isMessageUnread,
  isThreadUnread,
  listedDirectThreads,
  MESSAGES_EMPTY,
  MESSAGES_LOAD_ERROR,
  MESSAGES_TRY_AGAIN,
  chatRowLabel,
  messageTapOpensMenu,
  showInboxDot,
  dmConversationFace,
  unreadDirectThreadCount,
  withTimeout,
  type UnreadThread,
} from '../lib/dm/safety';

const direct = (id: string, participants: string[], lastMessageAt: number | null): UnreadThread => ({
  id,
  type: 'direct',
  participants,
  lastMessageAt,
});

describe('DM report reasons', () => {
  it('uses the iOS list, in order, including Child safety', () => {
    assert.deepEqual(
      DM_REPORT_REASONS.map(reason => reason.label),
      [
        'Sexual content',
        'Hate or harassment',
        'Violence or self-harm',
        'Child safety',
        'Copyright or impersonation',
        'Spam or scam',
        'Something else',
      ]
    );
    assert.deepEqual(
      DM_REPORT_REASONS.map(reason => reason.id),
      [
        'sexual',
        'hate_harassment',
        'violence_self_harm',
        'child_safety',
        'copyright_impersonation',
        'spam_scam',
        'other',
      ]
    );
    assert.equal(DM_REPORT_REASONS[0].label, 'Sexual content');
    assert.notEqual(DM_REPORT_REASONS[0].label, REPORT_REASONS[0].label);
    assert.equal(DM_REPORT_REASONS[3].label, 'Child safety');
  });

  it('writes the dm_message report shape the rules allow', () => {
    const report = dmMessageReportDocument(
      {
        reporterUid: 'alice',
        reportedUserId: 'bob',
        threadId: 'c1',
        messageId: 'm1',
        reason: 'child_safety',
      },
      'server-time'
    );
    assert.deepEqual(Object.keys(report).sort(), [
      'createdAt',
      'messageId',
      'reason',
      'reporterUid',
      'status',
      'targetId',
      'targetOwnerId',
      'targetType',
      'threadId',
    ]);
    assert.equal(report.targetType, 'dm_message');
    assert.equal(report.targetId, 'm1');
    assert.equal(report.messageId, 'm1');
    assert.equal(report.threadId, 'c1');
    assert.equal(report.targetOwnerId, 'bob');
    assert.equal(report.reporterUid, 'alice');
    assert.equal(report.reason, 'child_safety');
    assert.equal(report.status, 'open');
    assert.equal(report.createdAt, 'server-time');
    assert.equal('note' in report, false);
    assert.equal('songId' in report, false);
    assert.equal(
      dmReportInputError({
        reporterUid: '',
        reportedUserId: 'bob',
        threadId: 'c1',
        messageId: 'm1',
        reason: 'spam_scam',
      }),
      DM_REPORT_FAILED
    );
  });

  it('times out a hung report write with the iOS error', async () => {
    await assert.rejects(withTimeout(new Promise(() => undefined), 20), (error: unknown) => {
      return error instanceof Error && error.message === DM_REPORT_FAILED;
    });
    assert.equal(await withTimeout(Promise.resolve('id'), 50), 'id');
  });
});

describe('blocked DM pair', () => {
  const participants = ['alice', 'bob'];

  it('disables the pair when either side is blocked', () => {
    assert.equal(
      directPairBlocked({
        selfUid: 'alice',
        participants,
        blockedUids: ['bob'],
      }),
      true
    );
    assert.equal(
      directPairBlocked({
        selfUid: 'alice',
        participants,
        blockedUids: [],
        rulesDenied: true,
      }),
      true
    );
    assert.equal(
      directPairBlocked({
        selfUid: 'alice',
        participants,
        blockedUids: [],
      }),
      false
    );
    assert.equal(
      directPairBlocked({
        selfUid: 'alice',
        participants: ['alice', 'bob', 'cara'],
        blockedUids: ['bob'],
        rulesDenied: true,
      }),
      false
    );
    assert.equal(DM_CANT_MESSAGE, "You can't message this person.");
    assert.equal(DM_CONVERSATION_UNAVAILABLE, 'This conversation is unavailable.');
    assert.equal(DM_BLOCK_TITLE, 'Block this person?');
    assert.equal(DM_BLOCK_BODY, "You won't see this conversation, and new messages stop.");
    assert.equal(DM_BLOCK_FAILED, "Couldn't block this person. Try again.");
    assert.equal(DM_REPORT_TITLE, 'Report this message');
    assert.equal(DM_REPORT_FAILED, "Couldn't send report. Try again.");
    assert.equal(REPORT_THANKS, "Thanks. We'll review this within 24 hours.");
  });

  it('treats a rules rejection as the other side blocking the send', () => {
    assert.equal(isDmSendBlockedByRules({ code: 'permission-denied' }), true);
    assert.equal(isDmSendBlockedByRules({ code: 'firestore/permission-denied' }), true);
    assert.equal(
      isDmSendBlockedByRules(new Error('Missing or insufficient permissions.')),
      true
    );
    assert.equal(isDmSendBlockedByRules(new Error('Conversation not found')), false);
    assert.equal(isDmSendBlockedByRules(null), false);
  });
});

describe('artist DM faces', () => {
  it('shows the artist to a fan and the other person to the owner', () => {
    const fan = dmConversationFace({
      selfUid: 'nick',
      otherUid: 'rachel',
      artistId: 'rachel-artist',
      artistName: 'Rachel',
      artistPhoto: 'https://cdn.example/rachel.jpg',
      artistOwnerId: 'rachel',
      peerName: 'Nick Kalpakis',
      peerPhoto: 'https://cdn.example/nick.jpg',
    });
    assert.equal(fan.title, 'Rachel');
    assert.equal(fan.photoURL, 'https://cdn.example/rachel.jpg');
    assert.equal(fan.href, '/artists/rachel-artist');

    const owner = dmConversationFace({
      selfUid: 'rachel',
      otherUid: 'nick',
      artistId: 'rachel-artist',
      artistName: 'Rachel',
      artistPhoto: 'https://cdn.example/rachel.jpg',
      artistOwnerId: 'rachel',
      peerName: 'Nick Kalpakis',
      peerPhoto: 'https://cdn.example/nick.jpg',
    });
    assert.equal(owner.title, 'Nick Kalpakis');
    assert.equal(owner.photoURL, 'https://cdn.example/nick.jpg');
    assert.equal(owner.href, '/users/nick');
    assert.equal(
      dmConversationFace({
        selfUid: 'rachel',
        otherUid: 'nick',
        artistId: 'rachel-artist',
        artistName: 'Rachel',
        artistOwnerId: 'rachel',
        peerName: '  ',
      }).title,
      'A Streamstar listener'
    );
  });
});

describe('unread DM badge', () => {
  const threads = [
    direct('open', ['alice', 'bob'], 10),
    direct('quiet', ['alice', 'cara'], 9),
    direct('empty', ['alice', 'dave'], null),
    direct('blocked', ['alice', 'erin'], 8),
    { id: 'group', type: 'group' as const, participants: ['alice', 'bob'], lastMessageAt: 7 },
  ];

  it('counts listed direct threads the way iOS does and caps the badge at 99+', () => {
    const unreadById = { open: true, quiet: false, empty: true, blocked: true, group: true };
    assert.equal(unreadDirectThreadCount(threads, 'alice', ['erin'], unreadById), 1);
    assert.equal(unreadDirectThreadCount(threads, 'alice', [], { open: true, quiet: true }), 2);
    const unread = { id: 'u', readBy: ['bob'], deletedAt: null };
    const read = { id: 'r', readBy: ['alice', 'bob'], deletedAt: null };
    const deleted = { id: 'd', readBy: ['bob'], deletedAt: 1 };
    assert.equal(isMessageUnread(unread, 'alice'), true);
    assert.equal(isMessageUnread(read, 'alice'), false);
    assert.equal(isMessageUnread(deleted, 'alice'), false);
    assert.equal(isThreadUnread([read, unread], 'alice'), true);
    assert.equal(isThreadUnread([read], 'alice'), false);
    assert.equal(formatUnreadBadge(0), null);
    assert.equal(formatUnreadBadge(1), '1');
    assert.equal(formatUnreadBadge(99), '99');
    assert.equal(formatUnreadBadge(100), '99+');
    assert.equal(dmNavLabel(0), 'Chat');
    assert.equal(dmNavLabel(100), 'Chat, 99+ unread');
    assert.equal(showInboxDot(0, 0), false);
    assert.equal(showInboxDot(1, 0), true);
    assert.equal(showInboxDot(0, 2), true);
    assert.equal(showInboxDot(3, 4), true);
    const listed = listedDirectThreads(threads, 'alice', ['erin']);
    assert.deepEqual(
      listed.map(thread => thread.id),
      ['open', 'quiet']
    );
    assert.deepEqual(
      listedDirectThreads(threads, 'alice', []).map(thread => thread.id),
      ['open', 'quiet', 'blocked']
    );
    assert.deepEqual(listedDirectThreads(threads, '', []), []);
    assert.equal(chatRowLabel('Ada', true), 'Ada, Unread');
    assert.equal(chatRowLabel('Ada', false), 'Ada');
    assert.equal(MESSAGES_EMPTY, 'No messages yet');
    assert.equal(MESSAGES_LOAD_ERROR, "Couldn't load messages.");
    assert.equal(MESSAGES_TRY_AGAIN, 'Try again');
  });

  it('opens the message menu on a coarse tap and not on a fine hover pointer', () => {
    assert.equal(messageTapOpensMenu({ hoverFine: false, own: false }), true);
    assert.equal(messageTapOpensMenu({ hoverFine: true, own: false }), false);
    assert.equal(messageTapOpensMenu({ hoverFine: false, own: true }), false);
  });
});

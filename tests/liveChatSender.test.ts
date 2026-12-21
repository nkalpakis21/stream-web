import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  LIVE_CHAT_GENERIC_NAME,
  isGenericLiveChatName,
  liveChatAuthorIds,
  liveChatSenderLabel,
  resolvedLiveChatName,
} from '../lib/liveChat/shared';

describe('live chat sender name', () => {
  it('prefers the display name, then the handle, then the generic label', () => {
    assert.equal(liveChatSenderLabel({ displayName: 'Ada', handle: 'ada' }), 'Ada');
    assert.equal(liveChatSenderLabel({ displayName: '  ', handle: '@ada' }), '@ada');
    assert.equal(liveChatSenderLabel({ displayName: null, handle: 'ada' }), '@ada');
    assert.equal(liveChatSenderLabel({ displayName: null, handle: null }), LIVE_CHAT_GENERIC_NAME);
    assert.equal(isGenericLiveChatName('Listener'), true);
    assert.equal(isGenericLiveChatName('Ada'), false);
  });

  it('uses a snapshotted name and only looks up a generic stored label', () => {
    assert.equal(
      resolvedLiveChatName({ authorName: LIVE_CHAT_GENERIC_NAME, senderName: 'Ada', senderHandle: null }),
      'Ada'
    );
    assert.equal(
      resolvedLiveChatName(
        { authorName: LIVE_CHAT_GENERIC_NAME, senderName: null, senderHandle: null },
        { displayName: null, handle: 'nova' }
      ),
      '@nova'
    );
    assert.equal(resolvedLiveChatName({ authorName: 'Bea' }), 'Bea');
  });

  it('accepts a bounded list of author ids for the public name lookup', () => {
    assert.deepEqual(liveChatAuthorIds(' ada, bob,ada,../x '), ['ada', 'bob']);
    assert.deepEqual(liveChatAuthorIds(''), []);
    assert.equal(liveChatAuthorIds(Array.from({ length: 45 }, (_, i) => `u${i}`).join(',')).length, 40);
  });
});
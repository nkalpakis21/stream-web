import './render-setup';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DmUnreadBadge } from '../components/navigation/DmUnreadBadge';
import {
  chatBottomObstruction,
  chatListPaneClass,
  chatThreadPaneClass,
  keyboardCoveredPx,
} from '../lib/dm/chatLayout';
import { showChatNavDot, showInboxDot, unreadDirectThreadCount } from '../lib/dm/safety';

const page = readFileSync(new URL('../app/chat/page.tsx', import.meta.url), 'utf8');
const threadView = readFileSync(new URL('../components/chat/ChatView.tsx', import.meta.url), 'utf8');
const nav = readFileSync(new URL('../components/navigation/SiteHeader.tsx', import.meta.url), 'utf8');
const menu = readFileSync(new URL('../components/navigation/UserMenu.tsx', import.meta.url), 'utf8');
const hook = readFileSync(new URL('../hooks/useUnreadDmCount.ts', import.meta.url), 'utf8');
const badge = readFileSync(new URL('../lib/server/notificationBadge.ts', import.meta.url), 'utf8');
const model = readFileSync(new URL('../lib/server/notificationModel.ts', import.meta.url), 'utf8');
const modal = readFileSync(new URL('../components/chat/NewChatModal.tsx', import.meta.url), 'utf8');
const composer = readFileSync(new URL('../components/chat/MessageComposer.tsx', import.meta.url), 'utf8');
const tailwind = readFileSync(new URL('../tailwind.config.js', import.meta.url), 'utf8');
const frameCss = readFileSync(new URL('../components/chat/chat-layout.css', import.meta.url), 'utf8');
const chatViewport = readFileSync(new URL('../app/chat/layout.tsx', import.meta.url), 'utf8');

describe('chat layout below and above lg', () => {
  it('shows only the list below lg, and the empty thread pane at lg', () => {
    const list = chatListPaneClass(false);
    const threadPane = chatThreadPaneClass(false);
    assert.equal(list, 'flex');
    assert.doesNotMatch(list, /hidden/);
    assert.match(threadPane, /(^|\s)hidden(\s|$)/);
    assert.match(threadPane, /lg:flex/);
    assert.match(page, /chatListPaneClass\(threadOpen\)/);
    assert.match(page, /chatThreadPaneClass\(threadOpen\)/);
    assert.match(page, /lg:grid-cols-3/);
    assert.match(page, /data-chat-pane="list"/);
    assert.match(page, /data-chat-pane="thread"/);
    assert.match(threadView, /Select a conversation/);
  });

  it('shows only the thread below lg, with a back control, and both panes at lg', () => {
    const list = chatListPaneClass(true);
    const threadPane = chatThreadPaneClass(true);
    assert.match(list, /(^|\s)hidden(\s|$)/);
    assert.match(list, /lg:flex/);
    assert.equal(threadPane, 'flex');
    assert.doesNotMatch(threadPane, /hidden/);
    assert.match(page, /href="\/chat"/);
    assert.match(page, /data-chat-back=""/);
    assert.match(page, /lg:hidden/);
    assert.match(page, />\s*Back\s*</);
    assert.match(page, /setSelectedConversationId\(null\)/);
    assert.match(tailwind, /lib\/dm\/chatLayout\.ts/);
  });

  it('fits the open thread above the player, tab bar, and keyboard', () => {
    assert.match(page, /chat-thread-frame/);
    assert.match(page, /useChatKeyboardInset\(Boolean\(user\) && threadOpen\)/);
    assert.match(frameCss, /100dvh/);
    assert.match(frameCss, /env\(safe-area-inset-bottom, 0px\)/);
    assert.match(frameCss, /var\(--tab-h, 56px\)/);
    assert.match(frameCss, /var\(--player-m, 56px\)/);
    assert.match(frameCss, /var\(--chat-keyboard, 0px\)/);
    assert.match(frameCss, /@media \(min-width: 1024px\)/);
    assert.match(chatViewport, /interactiveWidget: 'resizes-content'/);
    assert.match(chatViewport, /viewportFit: 'cover'/);
    assert.match(chatViewport, /title: 'Chat'/);
    assert.match(chatViewport, /index: false/);
    assert.equal(keyboardCoveredPx(800, 800), 0);
    assert.equal(keyboardCoveredPx(800, 470), 330);
    assert.equal(keyboardCoveredPx(Number.NaN, 10), 0);
    assert.equal(chatBottomObstruction(0, 112), 112);
    assert.equal(chatBottomObstruction(40, 112), 112);
    assert.equal(chatBottomObstruction(320, 112), 320);
    assert.match(page, /lg:min-h-\[600px\]/);
    assert.match(composer, /shrink-0/);
  });
});

describe('Chat nav dot source', () => {
  it('keeps the client count: the badge route includes activity and skips blocks', () => {
    assert.match(badge, /countUnreadActivity/);
    assert.match(badge, /lastMessageAt/);
    assert.doesNotMatch(badge, /isListedDirectThread/);
    assert.doesNotMatch(badge, /blockedUids/);
    assert.match(model, /total: safeDms \+ safeActivity/);
    assert.match(hook, /unreadDirectThreadCount/);
    assert.match(nav, /useUnreadDmCount\(\)/);
    assert.match(nav, /showChatNavDot\(dmUnread\)/);
    assert.match(nav, /<DmUnreadBadge count=\{dmUnread\} \/>/);
    assert.doesNotMatch(nav, /\/api\/notifications\/badge/);
    assert.doesNotMatch(menu, /\/api\/notifications\/badge/);
    assert.match(menu, /showChatNavDot\(dmUnread\)/);
    assert.match(menu, /showInboxDot\(dmUnread, unreadCount\)/);
  });

  it('does not light the Chat dot when only activity is unread', () => {
    const activityOnly = { dms: 0, activity: 4, total: 4 };
    assert.equal(showChatNavDot(activityOnly.dms), false);
    assert.equal(showInboxDot(activityOnly.dms, activityOnly.activity), true);
    assert.equal(showChatNavDot(activityOnly.total), true);
    assert.equal(
      renderToStaticMarkup(createElement(DmUnreadBadge, { count: activityOnly.dms })),
      ''
    );
    const lit = renderToStaticMarkup(createElement(DmUnreadBadge, { count: 1 }));
    assert.match(lit, /data-inbox-dot=""/);
    assert.match(lit, /width:10px/);
    assert.match(lit, /height:10px/);
    assert.match(lit, /background:#FF4D6A/i);
    assert.match(lit, /border:2px solid #0A0A10/i);
    assert.doesNotMatch(lit, />1</);
    const threads = [
      { id: 'empty', type: 'direct' as const, participants: ['alice', 'bob'], lastMessageAt: null },
      { id: 'blocked', type: 'direct' as const, participants: ['alice', 'cara'], lastMessageAt: 5 },
    ];
    const counted = unreadDirectThreadCount(threads, 'alice', ['cara'], { empty: true, blocked: true });
    assert.equal(counted, 0);
    assert.equal(showChatNavDot(counted), false);
    const open = unreadDirectThreadCount(
      [{ id: 'open', type: 'direct' as const, participants: ['alice', 'bob'], lastMessageAt: 5 }],
      'alice',
      [],
      { open: true }
    );
    assert.equal(showChatNavDot(open), true);
  });
});

describe('new chat face and composer', () => {
  it('uses DmAvatar in the new-chat modal', () => {
    assert.match(modal, /<DmAvatar /);
    assert.doesNotMatch(modal, /getAvatarGradient/);
  });

  it('drops the unused blocked composer branch', () => {
    assert.doesNotMatch(composer, /DmBlockedComposer/);
    assert.doesNotMatch(composer, /blocked\?:/);
    assert.doesNotMatch(composer, /if \(blocked\)/);
    assert.match(composer, /onPairBlocked/);
  });
});

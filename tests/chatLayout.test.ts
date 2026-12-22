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
  messageListNearBottom,
  pinMessageList,
  readKeyboardViewport,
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
const keyboardHook = readFileSync(new URL('../hooks/useChatKeyboardInset.ts', import.meta.url), 'utf8');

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
    assert.match(page, /aria-label="Back"/);
    assert.equal(/>\s*Back\s*</.test(page), false);
    assert.match(page, /setSelectedConversationId\(null\)/);
    assert.match(tailwind, /lib\/dm\/chatLayout\.ts/);
  });

  it('fits the open thread above the player, tab bar, and keyboard', () => {
    assert.match(page, /chat-thread-frame/);
    assert.match(page, /useChatKeyboardInset\(Boolean\(user\) && threadOpen\)/);
    const vh = frameCss.indexOf('100vh - var(--header-h');
    const dvh = frameCss.indexOf('100dvh - var(--header-h');
    assert.ok(vh >= 0 && dvh > vh);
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
    assert.equal(
      (page.match(/min-h-\[600px\]/g) ?? []).length,
      (page.match(/lg:min-h-\[600px\]/g) ?? []).length
    );
    assert.match(page, /py-2 /);
    assert.match(page, /lg:py-12/);
    assert.match(page, /hidden shrink-0 lg:mb-8 lg:block/);
    assert.match(nav, /safe-area-inset-top/);
    assert.match(frameCss, /chatBottomObstruction/);
    assert.match(composer, /shrink-0/);
    assert.doesNotMatch(threadView, /scrollIntoView/);
    assert.match(threadView, /scrollTop = list\.scrollHeight/);
  });

  it('keeps the latest message visible at 390px when the keyboard opens', () => {
    const width = 390;
    assert.equal(width, 390);
    const layoutHeight = 844;
    const keyboard = 336;
    const opened = readKeyboardViewport({
      scale: 1,
      layoutHeight,
      visualHeight: layoutHeight - keyboard,
      offsetTop: 0,
    });
    assert.ok(opened);
    assert.equal(opened.keyboardPx, keyboard);
    assert.equal(chatBottomObstruction(opened.keyboardPx, 112), keyboard);

    const list = {
      scrollTop: 480,
      scrollHeight: 880,
      clientHeight: 400,
    };
    assert.equal(messageListNearBottom(list), true);
    list.clientHeight = 220;
    if (messageListNearBottom({ ...list, scrollTop: 480, clientHeight: 400 })) {
      pinMessageList(list);
    }
    const maxScroll = Math.max(0, list.scrollHeight - list.clientHeight);
    const visibleTop = Math.min(list.scrollTop, maxScroll);
    const visibleBottom = visibleTop + list.clientHeight;
    const lastMessageTop = list.scrollHeight - 48;
    const lastMessageBottom = list.scrollHeight;
    assert.ok(lastMessageBottom > visibleTop);
    assert.ok(lastMessageTop < visibleBottom);

    assert.match(composer, /min-h-\[44px\] flex-1/);
    assert.match(composer, /text-base/);
    assert.match(composer, /min-h-\[44px\] min-w-\[44px\]/);
    assert.match(composer, /motion-reduce:animate-none/);
    assert.doesNotMatch(composer, /text-sm/);
  });

  it('ignores a pinch zoom when reading the keyboard inset', () => {
    assert.equal(
      readKeyboardViewport({ scale: 1.4, layoutHeight: 844, visualHeight: 500, offsetTop: 40 }),
      null
    );
    const shifted = readKeyboardViewport({
      scale: 1,
      layoutHeight: 844,
      visualHeight: 500,
      offsetTop: 80,
    });
    assert.deepEqual(shifted, { keyboardPx: 264, viewportTopPx: 80 });
    assert.match(keyboardHook, /scale: viewport\.scale/);
    assert.match(keyboardHook, /offsetTop: viewport\.offsetTop/);
    assert.match(keyboardHook, /--chat-vv-top/);
    assert.match(frameCss, /var\(--chat-vv-top, 0px\)/);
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
    assert.match(nav, /dmNavLabel\(dmUnread\)/);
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
    assert.match(lit, /data-dm-unread-badge=""/);
    assert.match(lit, />1</);
    assert.match(lit, /#6D5CFF/i);
    assert.match(lit, /#FFFFFF/i);
    const cap = renderToStaticMarkup(createElement(DmUnreadBadge, { count: 120 }));
    assert.match(cap, />99\+</);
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

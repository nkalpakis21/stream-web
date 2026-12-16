import './render-setup';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  DmBlockedComposer,
  DmMessageMenuButton,
  DmSafetyDialog,
} from '../components/chat/DmSafetyDialog';
import { DmUnreadBadge } from '../components/navigation/DmUnreadBadge';
import { InboxUnreadDot } from '../components/navigation/InboxUnreadDot';
import { DM_REPORT_REASONS } from '../lib/dm/safety';
import { installTestDom } from './dom';

const css = readFileSync(new URL('../components/chat/dm-actions.css', import.meta.url), 'utf8');
const header = readFileSync(new URL('../components/chat/ConversationHeader.tsx', import.meta.url), 'utf8');
const reportWrite = readFileSync(new URL('../lib/dm/fileReport.ts', import.meta.url), 'utf8');
const nav = readFileSync(new URL('../components/navigation/SiteHeader.tsx', import.meta.url), 'utf8');
const menu = readFileSync(new URL('../components/navigation/UserMenu.tsx', import.meta.url), 'utf8');
const list = readFileSync(new URL('../components/chat/ChatList.tsx', import.meta.url), 'utf8');
const thread = readFileSync(new URL('../components/chat/ChatView.tsx', import.meta.url), 'utf8');
const chatPage = readFileSync(new URL('../app/chat/page.tsx', import.meta.url), 'utf8');
const avatar = readFileSync(new URL('../components/chat/DmAvatar.tsx', import.meta.url), 'utf8');

const noop = () => undefined;

function dialog(step: 'menu' | 'report' | 'block' | 'thanks', extra: Record<string, unknown> = {}) {
  return renderToStaticMarkup(
    createElement(DmSafetyDialog, {
      step,
      reason: null,
      error: null,
      busy: false,
      onDismiss: noop,
      onReport: noop,
      onAskBlock: noop,
      onConfirmBlock: noop,
      onSelectReason: noop,
      onSubmitReport: noop,
      ...extra,
    })
  );
}

describe('DM safety view', () => {
  it('shows Report and Block, then the seven iOS reasons', () => {
    const menu = dialog('menu');
    assert.match(menu, /data-dm-safety="menu"/);
    assert.match(menu, /role="menuitem"[^>]*>Report</);
    assert.match(menu, /comment-safety-danger[^>]*>Block</);
    assert.doesNotMatch(menu, />Block user</);
    const button = renderToStaticMarkup(
      createElement(DmMessageMenuButton, { open: false, onPress: noop })
    );
    assert.match(button, /aria-label="Message options"/);
    assert.match(button, /dm-message-menu/);
    assert.match(button, /⋯/);

    const report = dialog('report');
    assert.match(report, /Report this message/);
    assert.doesNotMatch(report, /Sexual or explicit/);
    assert.doesNotMatch(report, /Add details/);
    let cursor = -1;
    for (const reason of DM_REPORT_REASONS) {
      const at = report.indexOf(reason.label);
      assert.ok(at > cursor, reason.label);
      cursor = at;
    }
    assert.match(report, /data-report-submit=""[^>]*disabled/);
    const ready = dialog('report', { reason: 'child_safety' });
    assert.match(ready, /value="child_safety"[^>]*checked|checked="" value="child_safety"/);
    assert.doesNotMatch(ready, /data-report-submit=""[^>]*disabled/);
    const failed = dialog('report', { error: "Couldn't send report. Try again." });
    assert.match(failed, /Couldn&#x27;t send report\. Try again\./);

    const block = dialog('block');
    assert.match(block, /Block this person\?/);
    assert.match(block, /You won&#x27;t see this conversation, and new messages stop\./);
    assert.match(block, /data-safety-block=""/);
    assert.match(block, />Cancel</);
    const blockFailed = dialog('block', { error: "Couldn't block this person. Try again." });
    assert.match(blockFailed, /Couldn&#x27;t block this person\. Try again\./);

    const thanks = dialog('thanks');
    assert.match(thanks, /Thanks\. We&#x27;ll review this within 24 hours\./);
  });

  it('shows the iOS blocked-pair copy and disables the composer', () => {
    const blocked = renderToStaticMarkup(createElement(DmBlockedComposer));
    assert.match(blocked, /data-dm-composer="blocked"/);
    assert.match(blocked, /data-dm-unavailable=""/);
    assert.match(blocked, /This conversation is unavailable\./);
    assert.doesNotMatch(blocked, /You can&#x27;t message this person\./);
    assert.doesNotMatch(blocked, /<textarea/);
    assert.doesNotMatch(blocked, /Type a message/);
    assert.match(css, /\.dm-blocked-copy\s*\{[^}]*color:\s*#8b8896/i);
    assert.match(css, /\.dm-blocked-copy\s*\{[^}]*text-align:\s*center/);
  });

  it('reveals the message menu on hover or an open tap, and blocks from the header', () => {
    assert.match(css, /\.dm-message-menu\s*\{[^}]*opacity:\s*0/);
    assert.match(css, /@media \(hover: hover\) and \(pointer: fine\)/);
    assert.match(css, /\.dm-message:hover \.dm-message-menu/);
    assert.match(css, /\.dm-message\[data-actions-open='true'\] \.dm-message-menu\s*\{[^}]*opacity:\s*1/);
    assert.match(css, /@media \(pointer: coarse\)\s*\{[^}]*\.dm-message-menu\s*\{[^}]*display:\s*none/);
    assert.match(css, /\.dm-header-block\s*\{[^}]*min-height:\s*44px/);
    assert.match(css, /\.dm-header-block\s*\{[^}]*border-radius:\s*12px/);
    assert.match(css, /\.dm-header-block\s*\{[^}]*color:\s*#ff4d6a/i);
    assert.match(header, /data-dm-header-block=""/);
    assert.match(header, />\s*Block\s*</);
  });

  it('caps the nav badge at 99+ and files reports on the shared collection', () => {
    assert.equal(renderToStaticMarkup(createElement(DmUnreadBadge, { count: 0 })), '');
    const three = renderToStaticMarkup(createElement(DmUnreadBadge, { count: 3 }));
    assert.match(three, /data-inbox-dot=""/);
    assert.doesNotMatch(three, />3</);
    const cap = renderToStaticMarkup(createElement(DmUnreadBadge, { count: 120 }));
    assert.match(cap, /data-inbox-dot=""/);
    assert.doesNotMatch(cap, /99\+/);
    assert.match(nav, /Chat, unread/);
    assert.doesNotMatch(nav, /dmNavLabel/);
    const dot = renderToStaticMarkup(createElement(InboxUnreadDot, { unread: true, corner: true }));
    assert.match(dot, /data-inbox-dot=""/);
    assert.match(dot, /width:10px/);
    assert.match(dot, /height:10px/);
    assert.match(dot, /border:2px solid #0A0A10/i);
    assert.match(dot, /background:#FF4D6A/i);
    assert.match(dot, /top:-2px/);
    assert.match(dot, /right:-2px/);
    assert.doesNotMatch(dot, />[^<]*\d/);
    assert.equal(renderToStaticMarkup(createElement(InboxUnreadDot, { unread: false })), '');
    assert.match(menu, /InboxUnreadDot/);
    assert.match(menu, /showInboxDot\(dmUnread, unreadCount\)/);
    assert.doesNotMatch(menu, /DmUnreadBadge/);
    assert.doesNotMatch(menu, /width:\s*18/);
    assert.match(list, /listedDirectThreads\(/);
    assert.match(thread, /router\.replace\('\/chat'/);
    assert.match(chatPage, /setSelectedConversationId\(null\)/);
    assert.match(thread, /blockedReady/);
    assert.match(thread, /conversation\?\.type !== 'direct'/);
    assert.match(thread, /DmAvatar/);
    assert.match(list, /DmAvatar/);
    assert.match(header, /DmAvatar/);
    assert.doesNotMatch(thread, /getAvatarGradient/);
    assert.match(avatar, /#14141C/);
    assert.match(avatar, /#E8E6F2/);
    assert.match(avatar, /#2A2A38/);
    assert.match(thread, /MESSAGES_EMPTY/);
    assert.match(thread, /MESSAGES_LOAD_ERROR/);
    assert.match(thread, /MESSAGES_TRY_AGAIN/);
    const sending = dialog('report', { reason: 'child_safety', busy: true });
    assert.match(sending, /Sending…/);
    const block = dialog('block');
    assert.match(block, /tabindex="-1"/);
    assert.match(block, /data-safety-cancel=""/);
    assert.match(reportWrite, /COLLECTIONS\.reports/);
    assert.match(reportWrite, /serverTimestamp\(\)/);
    assert.doesNotMatch(reportWrite, /\/api\/reports/);
    assert.doesNotMatch(reportWrite, /firestore\.rules/);
  });

  it('focuses Cancel, not Block, and returns focus to the trigger', async () => {
    const restore = installTestDom();
    try {
      const host = document.createElement('div');
      document.body.appendChild(host);
      const trigger = document.createElement('button');
      document.body.appendChild(trigger);
      trigger.focus();
      const root = createRoot(host);
      await act(async () => {
        root.render(
          createElement(DmSafetyDialog, {
            step: 'block',
            reason: null,
            error: null,
            busy: false,
            onDismiss: noop,
            onReport: noop,
            onAskBlock: noop,
            onConfirmBlock: noop,
            onSelectReason: noop,
            onSubmitReport: noop,
          })
        );
      });
      const cancel = document.querySelector('[data-safety-cancel]');
      assert.ok(cancel);
      assert.equal(document.activeElement, cancel);
      assert.notEqual(document.activeElement, document.querySelector('[data-safety-block]'));
      assert.equal(document.querySelector('.comment-safety-scrim')?.getAttribute('tabindex'), '-1');
      await act(async () => {
        root.unmount();
      });
      assert.equal(document.activeElement, trigger);
    } finally {
      restore();
    }
  });
});

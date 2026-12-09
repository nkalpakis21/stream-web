import './render-setup';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { CommentMoreButton, CommentSafetyView } from '../components/comments/CommentSafetyView';
import { REPORT_REASONS } from '../lib/safety/reportPayload';
import { installTestDom } from './dom';

const css = readFileSync(new URL('../components/comments/comment-safety.css', import.meta.url), 'utf8');

const noop = () => undefined;

function view(step: 'menu' | 'block' | 'report' | 'thanks', extra: Record<string, unknown> = {}) {
  return renderToStaticMarkup(
    createElement(CommentSafetyView, {
      step,
      authorName: 'Ada',
      reason: null,
      note: '',
      error: null,
      busy: false,
      onDismiss: noop,
      onReport: noop,
      onAskBlock: noop,
      onConfirmBlock: noop,
      onSelectReason: noop,
      onNote: noop,
      onSubmitReport: noop,
      ...extra,
    })
  );
}

describe('comment safety view', () => {
  it('shows Report and Block user on someone else, with the author in the button name', () => {
    const menu = view('menu');
    assert.match(menu, /data-comment-safety="menu"/);
    assert.match(menu, />Report</);
    assert.match(menu, /comment-safety-danger[^>]*>Block user</);
    assert.doesNotMatch(menu, />Edit</);
    assert.doesNotMatch(menu, />Delete</);
    const button = renderToStaticMarkup(
      createElement(CommentMoreButton, {
        authorName: 'Ada',
        pending: false,
        expanded: false,
        onPress: noop,
      })
    );
    assert.match(button, /aria-label="Comment options, Ada"/);
    assert.match(button, /comment-more/);
    assert.match(button, /•••/);
    const pending = renderToStaticMarkup(
      createElement(CommentMoreButton, {
        authorName: '',
        pending: true,
        expanded: false,
        onPress: noop,
      })
    );
    assert.match(pending, /aria-label="Comment options"/);
  });

  it('confirms a block with the iOS sentence and shows the report form', () => {
    const block = view('block');
    assert.match(block, /Block Ada\? You won&#x27;t see their comments\./);
    const waiting = view('block', { pending: 'Still blocking…' });
    assert.match(waiting, /data-safety-pending=""/);
    assert.match(waiting, /role="status"/);
    assert.match(waiting, /Still blocking…/);
    assert.match(waiting, /comment-safety-pending/);
    assert.match(waiting, /comment-safety-danger[^"]*" disabled=""/);
    assert.doesNotMatch(waiting, /data-safety-error=""/);
    assert.match(
      css,
      /\.comment-safety-row\.comment-safety-danger:disabled\s*\{[^}]*background:\s*#2a2a38/i
    );
    assert.match(
      css,
      /\.comment-safety-row\.comment-safety-danger:disabled\s*\{[^}]*color:\s*#8b8896/i
    );
    assert.match(
      css,
      /\.comment-safety-row\.comment-safety-danger:disabled\s*\{[^}]*opacity:\s*1/
    );
    assert.match(css, /\.comment-safety-pending\s*\{[^}]*color:\s*#8b8896/i);
    assert.match(block, /comment-safety-question/);
    assert.match(block, /comment-safety-danger[^>]*>Block</);
    assert.doesNotMatch(block, /disabled=""/);
    const report = view('report');
    assert.match(report, /Report this comment/);
    for (const reason of REPORT_REASONS) {
      assert.match(report, new RegExp(reason.label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    }
    assert.match(report, /Add details \(optional\)/);
    assert.match(report, /data-report-submit=""/);
    assert.match(report, /disabled=""/);
    const ready = view('report', { reason: 'spam_scam' });
    assert.doesNotMatch(ready, /data-report-submit=""[^>]*disabled/);
    const sending = view('report', { reason: 'spam_scam', busy: true });
    assert.match(sending, /Sending…/);
    assert.match(sending, /disabled=""/);
    const limited = view('report', { error: "You've sent a lot of reports. Try again in a bit." });
    assert.match(limited, /You&#x27;ve sent a lot of reports\. Try again in a bit\./);
    const failed = view('report', { error: "Couldn't send that report. Try again." });
    assert.match(failed, /data-safety-error=""/);
    assert.match(failed, /Couldn&#x27;t send that report\. Try again\./);
    const thanks = view('thanks');
    assert.match(thanks, /Thanks\. We&#x27;ll review this within 24 hours\./);
    assert.match(thanks, />Close</);
  });

  it('uses a 44px target, 12px radius, red block text, and a solid disabled submit', () => {
    assert.match(css, /\.comment-more\s*\{[^}]*width:\s*44px/);
    assert.match(css, /\.comment-more\s*\{[^}]*height:\s*44px/);
    assert.match(css, /\.comment-safety-card\s*\{[^}]*border-radius:\s*12px/);
    assert.match(css, /\.comment-safety-row\s*\{[^}]*border-radius:\s*12px/);
    assert.match(css, /\.comment-safety-submit\s*\{[^}]*border-radius:\s*12px/);
    assert.match(css, /\.comment-safety-note\s*\{[^}]*border-radius:\s*12px/);
    assert.match(css, /\.comment-safety-danger\s*\{[^}]*color:\s*#ff4d6a/i);
    const disabled = css.slice(css.indexOf('.comment-safety-submit:disabled'));
    assert.match(disabled, /background:\s*#2a2a38/i);
    assert.match(disabled, /color:\s*#8b8896/i);
    assert.match(disabled, /opacity:\s*1/);
    assert.doesNotMatch(disabled, /opacity:\s*0\./);
    assert.match(css, /height:\s*100vh/);
    assert.match(css, /height:\s*100dvh/);
    assert.match(css, /max-height:[^;]*100dvh/);
    assert.match(css, /padding-bottom:[^;]*env\(safe-area-inset-bottom\)/);
    assert.match(css, /\.comment-safety-reason input\s*\{[^}]*appearance:\s*none/);
    assert.match(css, /\.comment-safety-reason input\s*\{[^}]*width:\s*20px/);
    assert.match(css, /\.comment-safety-reason input\s*\{[^}]*height:\s*20px/);
    assert.match(css, /\.comment-safety-reason input\s*\{[^}]*border-radius:\s*50%/);
    assert.match(css, /\.comment-safety-reason input\s*\{[^}]*border:\s*1\.5px solid #8b8896/i);
    assert.match(css, /\.comment-safety-reason input\s*\{[^}]*background:\s*#1c1c28/i);
    assert.match(css, /\.comment-safety-reason input:checked\s*\{[^}]*border:\s*6px solid #e8e6f2/i);
    assert.doesNotMatch(css, /accent-color/);
    assert.match(css, /\.comment-safety-row:focus-visible[\s\S]*\.comment-safety-note:focus-visible\s*\{[^}]*outline:\s*2px solid #e8e6f2/i);
    assert.match(
      css,
      /html\.listen button\.comment-more:focus-visible,\s*\.comment-more:focus-visible\s*\{[^}]*outline:\s*2px solid var\(--accent,\s*#e8e6f2\)[^}]*outline-offset:\s*2px/i
    );
    assert.match(css, /\.comment-safety-submit:focus-visible/);
    assert.match(css, /\.comment-safety-question\s*\{[^}]*color:\s*#f5f4f8/i);
  });

  it('moves focus from Block to Cancel when Block becomes disabled', async () => {
    const restore = installTestDom();
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    const props = {
      authorName: 'Ada',
      reason: null,
      note: '',
      error: null,
      busy: false,
      onDismiss: noop,
      onReport: noop,
      onAskBlock: noop,
      onConfirmBlock: noop,
      onSelectReason: noop,
      onNote: noop,
      onSubmitReport: noop,
    };
    try {
      await act(async () => {
        root.render(createElement(CommentSafetyView, { ...props, step: 'block', pending: null }));
      });
      const block = document.querySelector('[data-safety-block]');
      const cancel = document.querySelector('[data-safety-cancel]');
      assert.ok(block);
      assert.ok(cancel);
      assert.equal(document.activeElement, block);
      await act(async () => {
        root.render(
          createElement(CommentSafetyView, { ...props, step: 'block', pending: 'Still blocking…' })
        );
      });
      assert.equal(block.hasAttribute('disabled'), true);
      assert.equal(document.activeElement, cancel);
      assert.match(document.body.textContent ?? '', /Still blocking…/);
    } finally {
      await act(async () => {
        root.unmount();
      });
      restore();
    }
  });
});

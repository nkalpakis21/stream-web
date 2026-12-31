import './render-setup';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { act, createElement, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { nextBlockedUids } from '../lib/safety/blockList';
import { rejectOnTimeout } from '../lib/safety/timeout';
import {
  BLOCKED_ACCOUNTS_EMPTY,
  BLOCKED_ACCOUNTS_LOAD_ERROR,
  UNBLOCK_TOAST_MS,
  UNDO_FAILED_COPY,
  attachLateUnblockFailure,
  blockedAccountName,
  blockedAccountPhoto,
  blockedAccountRows,
  focusAfterUnblock,
  toastForUnblockFailure,
  toastForUndoFailure,
  toastsAfterUnblock,
  toastsAfterUndo,
  unblockFailedCopy,
  unblockToastCopy,
  type BlockedAccountRow,
  type UnblockToast,
} from '../lib/safety/blockedAccounts';
import { BlockedAccountsView, focusBlockedRowOrHeading } from '../components/settings/BlockedAccountsView';
import { installTestDom } from './dom';

const css = readFileSync(new URL('../components/settings/blocked-accounts.css', import.meta.url), 'utf8');
const provider = readFileSync(new URL('../components/providers/BlocksProvider.tsx', import.meta.url), 'utf8');
const settings = readFileSync(new URL('../components/settings/BlockedAccounts.tsx', import.meta.url), 'utf8');
const menu = readFileSync(new URL('../components/navigation/UserMenu.tsx', import.meta.url), 'utf8');

const ada: BlockedAccountRow = { uid: 'ada', name: 'Ada Lovelace', photoURL: 'https://cdn.example/ada.png' };
const ben: BlockedAccountRow = { uid: 'ben', name: 'Ben', photoURL: null };

function view(rows: BlockedAccountRow[], extra: Record<string, unknown> = {}) {
  return renderToStaticMarkup(
    createElement(BlockedAccountsView, {
      rows,
      ready: true,
      loadError: false,
      toasts: [],
      onUnblock: () => undefined,
      onUndo: () => undefined,
      onRetry: () => undefined,
      ...extra,
    })
  );
}

async function nextFrame() {
  await new Promise(resolve => setTimeout(resolve, 0));
  await new Promise(resolve => setTimeout(resolve, 0));
}

function Harness({ people = [ada, ben] }: { people?: BlockedAccountRow[] }) {
  const [rows, setRows] = useState<BlockedAccountRow[]>(people);
  const [toasts, setToasts] = useState<UnblockToast[]>([]);
  return createElement(BlockedAccountsView, {
    rows,
    ready: true,
    loadError: false,
    toasts,
    onRetry: () => undefined,
    onUnblock: (row: BlockedAccountRow) => {
      setRows(current => current.filter(item => item.uid !== row.uid));
      setToasts(current => toastsAfterUnblock(current, row, row.uid));
    },
    onUndo: (toast: UnblockToast) => {
      setToasts(current => toastsAfterUndo(current, toast.id));
      setRows(current =>
        current.some(item => item.uid === toast.uid)
          ? current
          : [...current, { uid: toast.uid, name: toast.name, photoURL: null }]
      );
    },
  });
}

describe('blocked account rows', () => {
  it('uses the profile name and photo, and falls back when the doc is missing', () => {
    assert.equal(blockedAccountName({ displayName: '  Ada  ', photoURL: null }), 'Ada');
    assert.equal(blockedAccountName({ displayName: ' ', photoURL: null }), 'Blocked user');
    assert.equal(blockedAccountName(null), 'Blocked user');
    assert.equal(blockedAccountPhoto('https://cdn.example/a.png'), 'https://cdn.example/a.png');
    assert.equal(blockedAccountPhoto('http://cdn.example/a.png'), 'http://cdn.example/a.png');
    assert.equal(blockedAccountPhoto('javascript:alert(1)'), null);
    assert.equal(blockedAccountPhoto(''), null);
    const profiles = new Map([
      ['ada', { displayName: 'Ada Lovelace', photoURL: 'https://cdn.example/ada.png' }],
    ]);
    const rows = blockedAccountRows(['ada', 'gone', 'ada'], profiles);
    assert.deepEqual(rows, [
      { uid: 'ada', name: 'Ada Lovelace', photoURL: 'https://cdn.example/ada.png' },
      { uid: 'gone', name: 'Blocked user', photoURL: null },
    ]);
  });

  it('unblocks in one step and undo blocks that person again', () => {
    assert.deepEqual(nextBlockedUids(['ada', 'ben'], 'ada', 'unblock'), ['ben']);
    assert.deepEqual(nextBlockedUids(['ben'], 'ada', 'block'), ['ben', 'ada']);
    const toast = toastsAfterUnblock([], ada, '1');
    assert.deepEqual(toast, [{ id: '1', uid: 'ada', name: 'Ada Lovelace', kind: 'unblocked' }]);
    assert.equal(unblockToastCopy(toast[0].name), 'Unblocked Ada Lovelace');
    assert.equal(unblockFailedCopy('Ada Lovelace'), "Couldn't unblock Ada Lovelace. Try again.");
    assert.equal(UNDO_FAILED_COPY, "Couldn't undo. Try again.");
    assert.equal(toastForUnblockFailure(ada, '2').kind, 'unblock-failed');
    assert.equal(toastForUndoFailure(toast[0], '3').kind, 'undo-failed');
    assert.deepEqual(toastsAfterUndo(toast, '1'), []);
    assert.deepEqual(focusAfterUnblock(0, 2), { index: 0 });
    assert.deepEqual(focusAfterUnblock(2, 2), { index: 1 });
    assert.deepEqual(focusAfterUnblock(0, 0), { heading: true });
    assert.equal(UNBLOCK_TOAST_MS, 5000);
    assert.match(provider, /unblockUser: targetUid => mutate\(targetUid, 'unblock'\)/);
    assert.match(provider, /beginBlockWrite\(blockWrites\.current, targetUid\)/);
    assert.doesNotMatch(provider, /action === 'block' \? beginBlockWrite/);
    assert.match(settings, /unblockUser\(row\.uid\)/);
    assert.match(settings, /blockUser\(toast\.uid\)/);
    assert.match(settings, /UNBLOCK_TOAST_MS/);
    const settingsAt = menu.indexOf('href="/settings"');
    assert.ok(settingsAt >= 0);
    assert.match(menu.slice(settingsAt, settingsAt + 2500), /\n\s*Settings\n/);
  });
});

describe('blocked accounts view', () => {
  it('renders the empty state and a row with an Unblock button', () => {
    const empty = view([]);
    assert.match(empty, /Blocked accounts/);
    assert.match(empty, /data-blocked-empty=""/);
    assert.match(empty, /You haven&#x27;t blocked anyone\./);
    assert.equal(BLOCKED_ACCOUNTS_EMPTY, "You haven't blocked anyone.");
    assert.doesNotMatch(empty, /data-unblock=/);
    const list = view([ada, ben]);
    assert.match(list, /tabindex="-1"/);
    assert.match(list, /id="blocked-accounts-heading"/);
    assert.match(list, /data-blocked-uid="ada"/);
    assert.match(list, /Ada Lovelace/);
    assert.match(list, /src="https:\/\/cdn\.example\/ada\.png"/);
    assert.match(list, /data-unblock="ada"/);
    assert.match(list, />Unblock</);
    assert.match(list, /blocked-accounts-avatar[^>]*>B</);
    assert.doesNotMatch(list, /data-blocked-empty/);
    const waiting = view([], { ready: false });
    assert.match(waiting, /data-blocked-loading=""/);
    assert.match(waiting, /aria-busy="true"/);
    assert.equal(waiting.match(/blocked-accounts-skeleton/g)?.length, 2);
    assert.doesNotMatch(waiting, /data-blocked-empty/);
    const failed = view([], { loadError: true });
    assert.match(failed, /data-blocked-load-error=""/);
    assert.match(failed, /Couldn&#x27;t load blocked accounts/);
    assert.match(failed, /data-blocked-retry=""/);
    assert.match(failed, />Try again</);
    assert.equal(BLOCKED_ACCOUNTS_LOAD_ERROR, "Couldn't load blocked accounts");
    assert.doesNotMatch(failed, /data-blocked-empty/);
    const pending = view([{ uid: 'gone', name: 'Blocked user', photoURL: null, namePending: true }]);
    assert.match(pending, /data-name-pending=""/);
    assert.doesNotMatch(pending, /Blocked user/);
    const toast = view([ben], {
      toasts: [{ id: '1', uid: 'ada', name: 'Ada Lovelace', kind: 'unblocked' }],
    });
    assert.match(toast, /role="status"/);
    assert.match(toast, /data-unblock-toast="ada"/);
    assert.match(toast, /Unblocked Ada Lovelace/);
    assert.match(toast, /data-undo="1"/);
    assert.match(toast, />Undo</);
    const unblockFailed = view([ben], {
      toasts: [{ id: 'e', uid: 'ada', name: 'Ada Lovelace', kind: 'unblock-failed' }],
    });
    assert.match(unblockFailed, /role="status"/);
    assert.match(unblockFailed, /data-toast-kind="unblock-failed"/);
    assert.match(unblockFailed, /Couldn&#x27;t unblock Ada Lovelace\. Try again\./);
    assert.doesNotMatch(unblockFailed, /data-undo=/);
    const undoFailed = view([ada], {
      toasts: [{ id: 'u', uid: 'ada', name: 'Ada Lovelace', kind: 'undo-failed' }],
    });
    assert.match(undoFailed, /Couldn&#x27;t undo\. Try again\./);
    assert.match(undoFailed, /role="status"/);
    assert.doesNotMatch(undoFailed, /data-undo=/);
    assert.match(settings, /toastForUnblockFailure/);
    assert.match(settings, /toastForUndoFailure/);
    assert.match(settings, /BlockWriteTimeoutError/);
  });

  it('uses the blocked-accounts card, row, button, toast, and empty type', () => {
    assert.match(css, /\.blocked-accounts-heading\s*\{[^}]*font-size:\s*13px/);
    assert.match(css, /\.blocked-accounts-heading\s*\{[^}]*font-weight:\s*600/);
    assert.match(css, /\.blocked-accounts-heading\s*\{[^}]*color:\s*#8b8896/i);
    assert.match(css, /\.blocked-accounts-card\s*\{[^}]*background:\s*#14141c/i);
    assert.match(css, /\.blocked-accounts-card\s*\{[^}]*border-radius:\s*12px/);
    assert.match(css, /\.blocked-accounts-card\s*\{[^}]*border:\s*1px solid #2a2a38/i);
    assert.match(css, /\.blocked-accounts-row\s*\{[^}]*height:\s*56px/);
    assert.match(css, /\.blocked-accounts-row\s*\{[^}]*padding:\s*0 16px/);
    assert.doesNotMatch(css, /\.blocked-accounts-row \+ \.blocked-accounts-row/);
    assert.doesNotMatch(css, /border-top:\s*1px solid #2a2a38/i);
    assert.match(css, /\.blocked-accounts-avatar\s*\{[^}]*width:\s*32px/);
    assert.match(css, /\.blocked-accounts-avatar\s*\{[^}]*height:\s*32px/);
    assert.match(css, /\.blocked-accounts-avatar\s*\{[^}]*border-radius:\s*50%/);
    assert.match(css, /\.blocked-accounts-name\s*\{[^}]*font-size:\s*15px/);
    assert.match(css, /\.blocked-accounts-name\s*\{[^}]*font-weight:\s*500/);
    assert.match(css, /\.blocked-accounts-name\s*\{[^}]*color:\s*#f5f4f8/i);
    assert.match(css, /\.blocked-accounts-unblock\s*\{[^}]*height:\s*32px/);
    assert.match(css, /\.blocked-accounts-unblock::before\s*\{[^}]*height:\s*44px/);
    assert.match(css, /\.blocked-accounts-undo::before\s*\{[^}]*height:\s*44px/);
    assert.match(css, /\.blocked-accounts-name-skeleton\s*\{[^}]*background:\s*#1c1c28/i);
    assert.match(css, /\.blocked-accounts-skeleton\s*\{[^}]*height:\s*56px/);
    assert.match(css, /\.blocked-accounts-skeleton\s*\{[^}]*background:\s*#1c1c28/i);
    assert.match(css, /\.blocked-accounts-load-error\s*\{[^}]*color:\s*#8b8896/i);
    assert.match(css, /\.blocked-accounts-retry\s*\{[^}]*height:\s*44px/);
    assert.match(css, /\.blocked-accounts-retry\s*\{[^}]*background:\s*#e8e6f2/i);
    assert.match(css, /\.blocked-accounts-unblock\s*\{[^}]*border-radius:\s*12px/);
    assert.match(css, /\.blocked-accounts-unblock\s*\{[^}]*border:\s*1px solid #2a2a38/i);
    assert.match(css, /\.blocked-accounts-unblock\s*\{[^}]*background:\s*transparent/);
    assert.match(css, /\.blocked-accounts-unblock\s*\{[^}]*color:\s*#e8e6f2/i);
    assert.match(
      css,
      /button\.blocked-accounts-unblock:focus-visible[\s\S]*outline:\s*2px solid var\(--accent,\s*#e8e6f2\)/i
    );
    assert.match(css, /\.blocked-accounts-toast\s*\{[^}]*background:\s*#1c1c28/i);
    assert.match(css, /\.blocked-accounts-toast\s*\{[^}]*border-radius:\s*12px/);
    assert.match(css, /\.blocked-accounts-undo\s*\{[^}]*color:\s*#e8e6f2/i);
    assert.match(css, /\.blocked-accounts-empty\s*\{[^}]*font-size:\s*14px/);
    assert.match(css, /\.blocked-accounts-empty\s*\{[^}]*color:\s*#8b8896/i);
    assert.match(css, /\.blocked-accounts-empty\s*\{[^}]*padding:\s*24px/);
    assert.match(css, /\.blocked-accounts-empty\s*\{[^}]*text-align:\s*center/);
  });

  it('removes the row on Unblock and puts it back when Undo re-blocks', async () => {
    const restore = installTestDom();
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    try {
      await act(async () => {
        root.render(createElement(Harness));
      });
      const unblock = host.querySelector<HTMLElement>('[data-unblock="ada"]');
      assert.ok(unblock);
      await act(async () => {
        unblock.click();
      });
      assert.equal(host.querySelector('[data-unblock="ada"]'), null);
      assert.match(host.textContent ?? '', /Unblocked Ada Lovelace/);
      const undo = host.querySelector<HTMLElement>('[data-undo="ada"]');
      assert.ok(undo);
      await act(async () => {
        undo.click();
      });
      assert.equal(host.querySelector('[data-unblock-toast="ada"]'), null);
      assert.ok(host.querySelector('[data-unblock="ada"]'));
      assert.match(host.textContent ?? '', /Ada Lovelace/);
    } finally {
      await act(async () => {
        root.unmount();
      });
      restore();
    }
  });

  it('moves focus to the next Unblock button, then the previous, then the heading', async () => {
    const cy: BlockedAccountRow = { uid: 'cy', name: 'Cy', photoURL: null };
    const restore = installTestDom();
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    const mount = async (people: BlockedAccountRow[]) => {
      await act(async () => {
        root.render(
          createElement(Harness, { people, key: people.map(person => person.uid).join('-') })
        );
      });
    };
    try {
      await mount([ada, ben, cy]);
      await act(async () => {
        host.querySelector<HTMLElement>('[data-unblock="ada"]')?.click();
      });
      await nextFrame();
      assert.ok(document.activeElement === host.querySelector('[data-unblock="ben"]'));

      await mount([ada, ben, cy]);
      await act(async () => {
        host.querySelector<HTMLElement>('[data-unblock="cy"]')?.click();
      });
      await nextFrame();
      assert.ok(document.activeElement === host.querySelector('[data-unblock="ben"]'));

      await mount([ada]);
      await act(async () => {
        host.querySelector<HTMLElement>('[data-unblock="ada"]')?.click();
      });
      await nextFrame();
      const heading = document.getElementById('blocked-accounts-heading');
      assert.ok(document.activeElement === heading);
    } finally {
      await act(async () => {
        root.unmount();
      });
      restore();
    }
  });

  it('shows the unblock error toast when a timed-out unblock later fails', async () => {
    let rejectLate: (error: Error) => void = () => undefined;
    const failing = new Promise<void>((_resolve, reject) => {
      rejectLate = reject;
    });
    const failingTimeout = await rejectOnTimeout(failing, 20).then(
      () => null,
      (error: unknown) => error
    );
    const toasts: string[] = [];
    assert.equal(
      attachLateUnblockFailure(failingTimeout, () => {
        toasts.push(toastForUnblockFailure(ada, 'late').kind);
      }),
      true
    );
    assert.deepEqual(toasts, []);
    rejectLate(new Error('rules'));
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.deepEqual(toasts, ['unblock-failed']);

    let resolveLate: () => void = () => undefined;
    const landing = new Promise<void>(resolve => {
      resolveLate = resolve;
    });
    const landingTimeout = await rejectOnTimeout(landing, 20).then(
      () => null,
      (error: unknown) => error
    );
    let quiet = 0;
    assert.equal(
      attachLateUnblockFailure(landingTimeout, () => {
        quiet += 1;
      }),
      true
    );
    resolveLate();
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.equal(quiet, 0);
    assert.match(settings, /attachLateUnblockFailure/);
    assert.match(settings, /toastForUnblockFailure/);
    assert.match(settings, /focusBlockedRowOrHeading/);
  });

  it('focuses the restored Unblock button after Undo', async () => {
    const restore = installTestDom();
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    try {
      await act(async () => {
        root.render(createElement(Harness, { people: [ada, ben] }));
      });
      await act(async () => {
        host.querySelector<HTMLElement>('[data-unblock="ben"]')?.click();
      });
      await nextFrame();
      await act(async () => {
        host.querySelector<HTMLElement>('[data-undo="ben"]')?.click();
      });
      await nextFrame();
      assert.ok(document.activeElement === host.querySelector('[data-unblock="ben"]'));
    } finally {
      await act(async () => {
        root.unmount();
      });
      restore();
    }
  });

  it('returns focus to the Unblock button after a failed Undo, or the heading when the row is gone', async () => {
    const restore = installTestDom();
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    const mount = async (keepRow: boolean) => {
      await act(async () => {
        root.render(
          createElement(BlockedAccountsView, {
            rows: keepRow ? [ada] : [],
            ready: true,
            loadError: false,
            toasts: [{ id: 'ada', uid: 'ada', name: 'Ada Lovelace', kind: 'unblocked' }],
            onUnblock: () => undefined,
            onRetry: () => undefined,
            onUndo: () => {
              // The write failed. The toast closes. The row stays only when it is still listed.
            },
          })
        );
      });
    };
    try {
      await mount(true);
      await act(async () => {
        host.querySelector<HTMLElement>('[data-undo="ada"]')?.click();
      });
      await nextFrame();
      assert.ok(document.activeElement === host.querySelector('[data-unblock="ada"]'));

      await mount(false);
      document.body.focus();
      await act(async () => {
        host.querySelector<HTMLElement>('[data-undo="ada"]')?.click();
      });
      await nextFrame();
      assert.equal(host.querySelector('[data-unblock="ada"]'), null);
      assert.ok(document.activeElement === document.getElementById('blocked-accounts-heading'));
      focusBlockedRowOrHeading('missing');
      assert.ok(document.activeElement === document.getElementById('blocked-accounts-heading'));
    } finally {
      await act(async () => {
        root.unmount();
      });
      restore();
    }
  });

  it('retries a failed blocked-accounts load', async () => {
    const restore = installTestDom();
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    let retries = 0;
    try {
      await act(async () => {
        root.render(
          createElement(BlockedAccountsView, {
            rows: [],
            ready: true,
            loadError: true,
            toasts: [],
            onUnblock: () => undefined,
            onUndo: () => undefined,
            onRetry: () => {
              retries += 1;
            },
          })
        );
      });
      await act(async () => {
        host.querySelector<HTMLElement>('[data-blocked-retry]')?.click();
      });
      assert.equal(retries, 1);
    } finally {
      await act(async () => {
        root.unmount();
      });
      restore();
    }
  });
});

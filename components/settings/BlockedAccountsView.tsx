'use client';

import { useState, type ReactNode } from 'react';
import { getInitials } from '@/lib/utils/avatar';
import {
  BLOCKED_ACCOUNTS_EMPTY,
  BLOCKED_ACCOUNTS_HEADING,
  BLOCKED_ACCOUNTS_LOAD_ERROR,
  BLOCKED_ACCOUNTS_RETRY,
  focusAfterUnblock,
  unblockToastMessage,
  type BlockedAccountRow,
  type UnblockToast,
} from '@/lib/safety/blockedAccounts';
import './blocked-accounts.css';

function BlockedAvatar({
  name,
  photoURL,
  pending,
}: {
  name: string;
  photoURL: string | null;
  pending: boolean;
}) {
  const [failed, setFailed] = useState(false);
  if (pending) {
    return <span className="blocked-accounts-avatar" aria-hidden="true" />;
  }
  if (photoURL && !failed) {
    return (
      // Profile photo from the user doc. The name sits beside it.
      // eslint-disable-next-line @next/next/no-img-element
      <img
        className="blocked-accounts-avatar"
        src={photoURL}
        alt=""
        width={32}
        height={32}
        onError={() => setFailed(true)}
      />
    );
  }
  return (
    <span className="blocked-accounts-avatar" aria-hidden="true">
      {getInitials(name)}
    </span>
  );
}

function focusUnblockAt(index: number) {
  const buttons = document.querySelectorAll<HTMLElement>('[data-unblock]');
  buttons[index]?.focus();
}

function focusUnblockUid(uid: string): boolean {
  const buttons = document.querySelectorAll<HTMLElement>('[data-unblock]');
  for (const button of buttons) {
    if (button.getAttribute('data-unblock') === uid) {
      button.focus();
      return true;
    }
  }
  return false;
}

/** After Undo, focus that row's Unblock button, or the heading when the row is gone. */
export function focusBlockedRowOrHeading(uid: string) {
  if (focusUnblockUid(uid)) return;
  document.getElementById('blocked-accounts-heading')?.focus();
}

export function BlockedAccountsView({
  rows,
  ready,
  loadError,
  toasts,
  onUnblock,
  onUndo,
  onRetry,
}: {
  rows: readonly BlockedAccountRow[];
  ready: boolean;
  loadError: boolean;
  toasts: readonly UnblockToast[];
  onUnblock: (row: BlockedAccountRow) => void;
  onUndo: (toast: UnblockToast) => void | Promise<void>;
  onRetry: () => void;
}) {
  const unblock = (row: BlockedAccountRow) => {
    const index = rows.findIndex(item => item.uid === row.uid);
    const target = focusAfterUnblock(index, Math.max(0, rows.length - 1));
    onUnblock(row);
    window.requestAnimationFrame(() => {
      if ('heading' in target) {
        document.getElementById('blocked-accounts-heading')?.focus();
        return;
      }
      focusUnblockAt(target.index);
    });
  };

  const undo = (toast: UnblockToast) => {
    const pending = onUndo(toast);
    const focus = () => {
      window.requestAnimationFrame(() => focusBlockedRowOrHeading(toast.uid));
    };
    if (pending && typeof (pending as Promise<void>).then === 'function') {
      void (pending as Promise<void>).then(focus, focus);
      return;
    }
    focus();
  };

  let body: ReactNode;
  if (!ready) {
    body = (
      <ul className="blocked-accounts-list" aria-busy="true" data-blocked-loading="">
        <li className="blocked-accounts-row blocked-accounts-skeleton" />
        <li className="blocked-accounts-row blocked-accounts-skeleton" />
      </ul>
    );
  } else if (loadError) {
    body = (
      <div className="blocked-accounts-load">
        <p className="blocked-accounts-load-error" data-blocked-load-error="">
          {BLOCKED_ACCOUNTS_LOAD_ERROR}
        </p>
        <button type="button" className="blocked-accounts-retry" data-blocked-retry="" onClick={onRetry}>
          {BLOCKED_ACCOUNTS_RETRY}
        </button>
      </div>
    );
  } else if (rows.length === 0) {
    body = (
      <p className="blocked-accounts-empty" data-blocked-empty="">
        {BLOCKED_ACCOUNTS_EMPTY}
      </p>
    );
  } else {
    body = (
      <ul className="blocked-accounts-list">
        {rows.map(row => (
          <li
            key={row.uid}
            className="blocked-accounts-row"
            data-blocked-uid={row.uid}
            aria-busy={row.namePending ? true : undefined}
          >
            <BlockedAvatar name={row.name} photoURL={row.photoURL} pending={Boolean(row.namePending)} />
            {row.namePending ? (
              <span className="blocked-accounts-name-skeleton" data-name-pending="" />
            ) : (
              <span className="blocked-accounts-name">{row.name}</span>
            )}
            <button
              type="button"
              className="blocked-accounts-unblock"
              data-unblock={row.uid}
              onClick={() => unblock(row)}
            >
              Unblock
            </button>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <section className="blocked-accounts" aria-labelledby="blocked-accounts-heading">
      <h2 id="blocked-accounts-heading" className="blocked-accounts-heading" tabIndex={-1}>
        {BLOCKED_ACCOUNTS_HEADING}
      </h2>
      <div className="blocked-accounts-card">{body}</div>
      {toasts.length > 0 ? (
        <div className="blocked-accounts-toasts">
          {toasts.map(toast => (
            <div
              key={toast.id}
              className="blocked-accounts-toast"
              role="status"
              data-unblock-toast={toast.uid}
              data-toast-kind={toast.kind}
            >
              <span className="blocked-accounts-toast-text">{unblockToastMessage(toast)}</span>
              {toast.kind === 'unblocked' ? (
                <button
                  type="button"
                  className="blocked-accounts-undo"
                  data-undo={toast.id}
                  onClick={() => undo(toast)}
                >
                  Undo
                </button>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}
    </section>
  );
}

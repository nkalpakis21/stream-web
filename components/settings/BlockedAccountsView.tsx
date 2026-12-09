'use client';

import { useState } from 'react';
import { getInitials } from '@/lib/utils/avatar';
import {
  BLOCKED_ACCOUNTS_EMPTY,
  BLOCKED_ACCOUNTS_HEADING,
  unblockToastCopy,
  type BlockedAccountRow,
  type UnblockToast,
} from '@/lib/safety/blockedAccounts';
import './blocked-accounts.css';

function BlockedAvatar({ name, photoURL }: { name: string; photoURL: string | null }) {
  const [failed, setFailed] = useState(false);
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

export function BlockedAccountsView({
  rows,
  ready,
  toasts,
  onUnblock,
  onUndo,
}: {
  rows: readonly BlockedAccountRow[];
  ready: boolean;
  toasts: readonly UnblockToast[];
  onUnblock: (row: BlockedAccountRow) => void;
  onUndo: (toast: UnblockToast) => void;
}) {
  return (
    <section className="blocked-accounts" aria-labelledby="blocked-accounts-heading">
      <h2 id="blocked-accounts-heading" className="blocked-accounts-heading">
        {BLOCKED_ACCOUNTS_HEADING}
      </h2>
      <div className="blocked-accounts-card" aria-busy={ready ? undefined : true}>
        {!ready ? null : rows.length === 0 ? (
          <p className="blocked-accounts-empty" data-blocked-empty="">
            {BLOCKED_ACCOUNTS_EMPTY}
          </p>
        ) : (
          <ul className="blocked-accounts-list">
            {rows.map(row => (
              <li key={row.uid} className="blocked-accounts-row" data-blocked-uid={row.uid}>
                <BlockedAvatar name={row.name} photoURL={row.photoURL} />
                <span className="blocked-accounts-name">{row.name}</span>
                <button
                  type="button"
                  className="blocked-accounts-unblock"
                  data-unblock={row.uid}
                  onClick={() => onUnblock(row)}
                >
                  Unblock
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {toasts.length > 0 ? (
        <div className="blocked-accounts-toasts">
          {toasts.map(toast => (
            <div
              key={toast.id}
              className="blocked-accounts-toast"
              role="status"
              data-unblock-toast={toast.uid}
            >
              <span className="blocked-accounts-toast-text">{unblockToastCopy(toast.name)}</span>
              <button type="button" className="blocked-accounts-undo" data-undo={toast.id} onClick={() => onUndo(toast)}>
                Undo
              </button>
            </div>
          ))}
        </div>
      ) : null}
    </section>
  );
}

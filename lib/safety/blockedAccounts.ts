/**
 * Blocked-account rows for account settings. Names and photos come from
 * public user docs. A missing doc still gets a row.
 */

import { BlockWriteTimeoutError } from '@/lib/safety/timeout';

export const BLOCKED_ACCOUNTS_HEADING = 'Blocked accounts';
export const BLOCKED_ACCOUNTS_EMPTY = "You haven't blocked anyone.";
export const BLOCKED_ACCOUNTS_LOAD_ERROR = "Couldn't load blocked accounts";
export const BLOCKED_ACCOUNTS_RETRY = 'Try again';
export const UNBLOCK_TOAST_MS = 5000;
export const UNDO_FAILED_COPY = "Couldn't undo. Try again.";

export type BlockedProfile = {
  displayName: string | null;
  photoURL: string | null;
};

export type BlockedAccountRow = {
  uid: string;
  name: string;
  photoURL: string | null;
  /** True until this person's profile doc has been read. */
  namePending?: boolean;
};

export type UnblockToastKind = 'unblocked' | 'unblock-failed' | 'undo-failed';

export type UnblockToast = {
  id: string;
  uid: string;
  name: string;
  kind: UnblockToastKind;
};

const MISSING_NAME = 'Blocked user';

export function blockedAccountName(profile: BlockedProfile | null | undefined): string {
  const name = profile?.displayName?.trim();
  return name || MISSING_NAME;
}

/** Only http(s) photos. Anything else falls back to initials. */
export function blockedAccountPhoto(url: string | null | undefined): string | null {
  const value = url?.trim() ?? '';
  if (!value) return null;
  if (value.startsWith('https://') || value.startsWith('http://')) return value;
  return null;
}

export function blockedAccountRows(
  uids: readonly string[],
  profiles: ReadonlyMap<string, BlockedProfile>
): BlockedAccountRow[] {
  const rows: BlockedAccountRow[] = [];
  for (const uid of uids) {
    if (!uid || rows.some(row => row.uid === uid)) continue;
    const profile = profiles.get(uid);
    rows.push({
      uid,
      name: blockedAccountName(profile),
      photoURL: blockedAccountPhoto(profile?.photoURL),
    });
  }
  return rows;
}

export function unblockToastCopy(name: string): string {
  return `Unblocked ${name}`;
}

export function unblockFailedCopy(name: string): string {
  return `Couldn't unblock ${name}. Try again.`;
}

export function unblockToastMessage(toast: Pick<UnblockToast, 'kind' | 'name'>): string {
  if (toast.kind === 'unblock-failed') return unblockFailedCopy(toast.name);
  if (toast.kind === 'undo-failed') return UNDO_FAILED_COPY;
  return unblockToastCopy(toast.name);
}

/**
 * After a row leaves, focus the next Unblock button, then the previous one,
 * then the section heading. `index` is the row that was removed. `remaining`
 * is how many rows are still on screen.
 */
export function focusAfterUnblock(
  index: number,
  remaining: number
): { index: number } | { heading: true } {
  if (remaining > 0 && index >= 0 && index < remaining) return { index };
  if (remaining > 0 && index > 0) return { index: Math.min(index - 1, remaining - 1) };
  return { heading: true };
}

export function toastsAfterUnblock(
  toasts: readonly UnblockToast[],
  row: BlockedAccountRow,
  id: string
): UnblockToast[] {
  return [
    ...toasts.filter(toast => toast.id !== id),
    { id, uid: row.uid, name: row.name, kind: 'unblocked' },
  ];
}

export function toastForUnblockFailure(row: BlockedAccountRow, id: string): UnblockToast {
  return { id, uid: row.uid, name: row.name, kind: 'unblock-failed' };
}

export function toastForUndoFailure(toast: Pick<UnblockToast, 'uid' | 'name'>, id: string): UnblockToast {
  return { id, uid: toast.uid, name: toast.name, kind: 'undo-failed' };
}

export function toastsAfterUndo(toasts: readonly UnblockToast[], id: string): UnblockToast[] {
  return toasts.filter(toast => toast.id !== id);
}

/**
 * A timed-out unblock stays optimistic until `late` settles.
 * A later rejection uses the same failure toast as an immediate unblock error.
 * Returns true when the error was a timeout and the late result is being watched.
 */
export function attachLateUnblockFailure(error: unknown, onReject: () => void): boolean {
  if (!(error instanceof BlockWriteTimeoutError)) return false;
  void error.late.then(
    () => undefined,
    () => onReject()
  );
  return true;
}

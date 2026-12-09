/**
 * Blocked-account rows for account settings. Names and photos come from
 * public user docs. A missing doc still gets a row.
 */

export const BLOCKED_ACCOUNTS_HEADING = 'Blocked accounts';
export const BLOCKED_ACCOUNTS_EMPTY = "You haven't blocked anyone.";
export const UNBLOCK_TOAST_MS = 5000;

export type BlockedProfile = {
  displayName: string | null;
  photoURL: string | null;
};

export type BlockedAccountRow = {
  uid: string;
  name: string;
  photoURL: string | null;
};

export type UnblockToast = {
  id: string;
  uid: string;
  name: string;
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

export function toastsAfterUnblock(
  toasts: readonly UnblockToast[],
  row: BlockedAccountRow,
  id: string
): UnblockToast[] {
  return [...toasts.filter(toast => toast.id !== id), { id, uid: row.uid, name: row.name }];
}

export function toastsAfterUndo(toasts: readonly UnblockToast[], id: string): UnblockToast[] {
  return toasts.filter(toast => toast.id !== id);
}

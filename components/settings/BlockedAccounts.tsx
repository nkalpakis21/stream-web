'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useBlocks } from '@/components/providers/BlocksProvider';
import { getUsersData } from '@/lib/services/users';
import { BlockWriteTimeoutError } from '@/lib/safety/timeout';
import {
  UNBLOCK_TOAST_MS,
  attachLateUnblockFailure,
  blockedAccountRows,
  toastForUnblockFailure,
  toastForUndoFailure,
  toastsAfterUndo,
  type BlockedAccountRow,
  type BlockedProfile,
  type UnblockToast,
} from '@/lib/safety/blockedAccounts';
import { BlockedAccountsView, focusBlockedRowOrHeading } from '@/components/settings/BlockedAccountsView';

async function loadProfiles(uids: readonly string[]): Promise<Map<string, BlockedProfile>> {
  const docs = await getUsersData([...uids]);
  const profiles = new Map<string, BlockedProfile>();
  docs.forEach((doc, uid) => {
    profiles.set(uid, {
      displayName: doc.displayName,
      photoURL: doc.photoURL,
    });
  });
  return profiles;
}

export function BlockedAccounts() {
  const { blockedUids, blockedReady, blockedError, retryBlocked, blockUser, unblockUser } = useBlocks();
  const ids = useMemo(() => [...blockedUids], [blockedUids]);
  const idsKey = ids.join('\n');
  const [profiles, setProfiles] = useState<Map<string, BlockedProfile>>(() => new Map());
  const [settledKey, setSettledKey] = useState('');
  const [toasts, setToasts] = useState<UnblockToast[]>([]);
  const nextId = useRef(1);
  const timers = useRef(new Map<string, number>());

  useEffect(() => {
    const handles = timers.current;
    return () => {
      handles.forEach(handle => window.clearTimeout(handle));
      handles.clear();
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    if (!idsKey) {
      setProfiles(new Map());
      return;
    }
    void loadProfiles(idsKey.split('\n'))
      .then(next => {
        if (!cancelled) setProfiles(next);
      })
      .catch(() => {
        if (!cancelled) setProfiles(new Map());
      })
      .finally(() => {
        if (!cancelled) setSettledKey(idsKey);
      });
    return () => {
      cancelled = true;
    };
  }, [idsKey]);

  const clearTimer = useCallback((id: string) => {
    const handle = timers.current.get(id);
    if (handle === undefined) return;
    window.clearTimeout(handle);
    timers.current.delete(id);
  }, []);

  const namesSettled = settledKey === idsKey;
  const rows = blockedAccountRows(ids, profiles).map(row => ({
    ...row,
    namePending: !namesSettled && !profiles.has(row.uid),
  }));

  const dismiss = useCallback(
    (id: string) => {
      clearTimer(id);
      setToasts(current => toastsAfterUndo(current, id));
    },
    [clearTimer]
  );

  const showToast = useCallback(
    (toast: UnblockToast) => {
      setToasts(current => [...current.filter(item => item.id !== toast.id), toast]);
      const handle = window.setTimeout(() => dismiss(toast.id), UNBLOCK_TOAST_MS);
      timers.current.set(toast.id, handle);
    },
    [dismiss]
  );

  const showUnblockFailure = (row: BlockedAccountRow, successToastId: string) => {
    dismiss(successToastId);
    const errorId = String(nextId.current);
    nextId.current += 1;
    showToast(toastForUnblockFailure(row, errorId));
  };

  const onUnblock = (row: BlockedAccountRow) => {
    const id = String(nextId.current);
    nextId.current += 1;
    showToast({ id, uid: row.uid, name: row.name, kind: 'unblocked' });
    void unblockUser(row.uid).catch((error: unknown) => {
      if (
        attachLateUnblockFailure(error, () => {
          showUnblockFailure(row, id);
        })
      ) {
        return;
      }
      showUnblockFailure(row, id);
    });
  };

  const onUndo = (toast: UnblockToast): Promise<void> => {
    dismiss(toast.id);
    return blockUser(toast.uid).then(
      () => undefined,
      (error: unknown) => {
        if (error instanceof BlockWriteTimeoutError) {
          void error.late.then(
            () => undefined,
            () => {
              window.requestAnimationFrame(() => focusBlockedRowOrHeading(toast.uid));
            }
          );
          return;
        }
        const errorId = String(nextId.current);
        nextId.current += 1;
        showToast(toastForUndoFailure(toast, errorId));
        window.requestAnimationFrame(() => focusBlockedRowOrHeading(toast.uid));
      }
    );
  };

  return (
    <BlockedAccountsView
      rows={rows}
      ready={blockedReady}
      loadError={blockedError}
      toasts={toasts}
      onUnblock={onUnblock}
      onUndo={onUndo}
      onRetry={retryBlocked}
    />
  );
}

'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useBlocks } from '@/components/providers/BlocksProvider';
import { getUsersData } from '@/lib/services/users';
import {
  UNBLOCK_TOAST_MS,
  blockedAccountRows,
  toastsAfterUnblock,
  toastsAfterUndo,
  type BlockedAccountRow,
  type BlockedProfile,
  type UnblockToast,
} from '@/lib/safety/blockedAccounts';
import { BlockedAccountsView } from '@/components/settings/BlockedAccountsView';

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
  const { blockedUids, blockedReady, blockUser, unblockUser } = useBlocks();
  const ids = useMemo(() => [...blockedUids], [blockedUids]);
  const idsKey = ids.join('\n');
  const [profiles, setProfiles] = useState<Map<string, BlockedProfile>>(() => new Map());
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
    const nextIds = idsKey ? idsKey.split('\n') : [];
    let cancelled = false;
    if (nextIds.length === 0) {
      setProfiles(new Map());
      return;
    }
    void loadProfiles(nextIds)
      .then(next => {
        if (!cancelled) setProfiles(next);
      })
      .catch(() => {
        if (!cancelled) setProfiles(new Map());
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

  const rows = blockedAccountRows(ids, profiles);

  const dismiss = useCallback(
    (id: string) => {
      clearTimer(id);
      setToasts(current => toastsAfterUndo(current, id));
    },
    [clearTimer]
  );

  const show = useCallback(
    (row: BlockedAccountRow, id: string) => {
      setToasts(current => toastsAfterUnblock(current, row, id));
      const handle = window.setTimeout(() => dismiss(id), UNBLOCK_TOAST_MS);
      timers.current.set(id, handle);
    },
    [dismiss]
  );

  const onUnblock = (row: BlockedAccountRow) => {
    const id = String(nextId.current);
    nextId.current += 1;
    show(row, id);
    void unblockUser(row.uid).catch(() => dismiss(id));
  };

  const onUndo = (toast: UnblockToast) => {
    dismiss(toast.id);
    void blockUser(toast.uid).catch(() => {
      show({ uid: toast.uid, name: toast.name, photoURL: null }, toast.id);
    });
  };

  return (
    <BlockedAccountsView
      rows={rows}
      ready={blockedReady}
      toasts={toasts}
      onUnblock={onUnblock}
      onUndo={onUndo}
    />
  );
}

'use client';

import { useEffect, useRef, useState } from 'react';
import { useAuth } from '@/components/providers/AuthProvider';
import { useBlocks } from '@/components/providers/BlocksProvider';
import { unreadDirectThreadCount, type UnreadThread } from '@/lib/dm/safety';
import { subscribeUnreadInbox } from '@/lib/dm/unreadInbox';

export function useUnreadDmCount(): number {
  const { user } = useAuth();
  const { blockedUids } = useBlocks();
  const [count, setCount] = useState(0);
  const blockedRef = useRef(blockedUids);
  const snapshotRef = useRef<{ threads: UnreadThread[]; unreadById: Record<string, boolean> }>({
    threads: [],
    unreadById: {},
  });
  blockedRef.current = blockedUids;

  const uid = user?.uid ?? '';

  useEffect(() => {
    if (!uid) {
      snapshotRef.current = { threads: [], unreadById: {} };
      setCount(0);
      return;
    }
    return subscribeUnreadInbox(uid, (threads, unreadById) => {
      snapshotRef.current = { threads, unreadById };
      setCount(unreadDirectThreadCount(threads, uid, blockedRef.current, unreadById));
    });
  }, [uid]);

  useEffect(() => {
    if (!uid) return;
    const { threads, unreadById } = snapshotRef.current;
    setCount(unreadDirectThreadCount(threads, uid, blockedUids, unreadById));
  }, [blockedUids, uid]);

  return count;
}

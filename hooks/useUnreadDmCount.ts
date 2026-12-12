'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/components/providers/AuthProvider';
import { useBlocks } from '@/components/providers/BlocksProvider';
import { unreadDirectThreadCount, type UnreadThread } from '@/lib/dm/safety';
import { subscribeUnreadInbox } from '@/lib/dm/unreadInbox';

type InboxSnap = { threads: UnreadThread[]; unreadById: Record<string, boolean> };

const inboxListeners = new Map<string, Set<(snap: InboxSnap) => void>>();
const inboxStops = new Map<string, () => void>();
const inboxLatest = new Map<string, InboxSnap>();

function listenInbox(uid: string, onChange: (snap: InboxSnap) => void): () => void {
  let bucket = inboxListeners.get(uid);
  if (!bucket) {
    bucket = new Set();
    inboxListeners.set(uid, bucket);
    inboxStops.set(
      uid,
      subscribeUnreadInbox(uid, (threads, unreadById) => {
        const snap = { threads, unreadById };
        inboxLatest.set(uid, snap);
        inboxListeners.get(uid)?.forEach(listener => listener(snap));
      })
    );
  }
  bucket.add(onChange);
  const latest = inboxLatest.get(uid);
  if (latest) onChange(latest);
  return () => {
    const current = inboxListeners.get(uid);
    current?.delete(onChange);
    if (current && current.size === 0) {
      inboxStops.get(uid)?.();
      inboxStops.delete(uid);
      inboxListeners.delete(uid);
      inboxLatest.delete(uid);
    }
  };
}

function useInboxSnap(): InboxSnap {
  const { user } = useAuth();
  const uid = user?.uid ?? '';
  const [snap, setSnap] = useState<InboxSnap>({ threads: [], unreadById: {} });

  useEffect(() => {
    if (!uid) {
      setSnap({ threads: [], unreadById: {} });
      return;
    }
    return listenInbox(uid, setSnap);
  }, [uid]);

  return uid ? snap : { threads: [], unreadById: {} };
}

export function useUnreadDmCount(): number {
  const { user } = useAuth();
  const { blockedUids } = useBlocks();
  const snap = useInboxSnap();
  const uid = user?.uid ?? '';
  return uid ? unreadDirectThreadCount(snap.threads, uid, blockedUids, snap.unreadById) : 0;
}

export function useUnreadThreadIds(): ReadonlySet<string> {
  const snap = useInboxSnap();
  const ids = new Set<string>();
  for (const [id, unread] of Object.entries(snap.unreadById)) {
    if (unread) ids.add(id);
  }
  return ids;
}

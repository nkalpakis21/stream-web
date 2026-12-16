'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '@/components/providers/AuthProvider';
import {
  beginBlockWrite,
  blockTargetAllowed,
  isCurrentBlockWrite,
  nextBlockedAfterTimeout,
  nextBlockedUids,
  type BlockWriteLedger,
} from '@/lib/safety/blockList';
import { subscribeBlockedUids, writeBlockedUids } from '@/lib/safety/blocks';
import { BlockWriteTimeoutError } from '@/lib/safety/timeout';

type BlocksContextValue = {
  blockedUids: ReadonlySet<string>;
  /** False until the first snapshot (or a signed-out clear) for this user. */
  blockedReady: boolean;
  /** The blocks subscription failed. The list is not "nobody is blocked". */
  blockedError: boolean;
  retryBlocked: () => void;
  blockUser: (targetUid: string) => Promise<void>;
  unblockUser: (targetUid: string) => Promise<void>;
};

const BlocksContext = createContext<BlocksContextValue | undefined>(undefined);

export function BlocksProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const uid = user?.uid ?? null;
  const [blocked, setBlocked] = useState<ReadonlySet<string>>(() => new Set());
  const [blockedReady, setBlockedReady] = useState(false);
  const [blockedError, setBlockedError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const listRef = useRef<string[]>([]);
  const pending = useRef<{ add: Set<string>; remove: Set<string> }>({
    add: new Set(),
    remove: new Set(),
  });
  const writeChain = useRef<Promise<void>>(Promise.resolve());
  const blockWrites = useRef<BlockWriteLedger>({ nextId: 0, latestByUid: {} });

  const publish = useCallback((uids: readonly string[]) => {
    listRef.current = [...uids];
    setBlocked(new Set(uids));
  }, []);

  useEffect(() => {
    pending.current.add.clear();
    pending.current.remove.clear();
    setBlockedReady(false);
    setBlockedError(false);
    if (!uid) {
      publish([]);
      setBlockedReady(true);
      return;
    }
    return subscribeBlockedUids(
      uid,
      uids => {
        for (const id of [...pending.current.add]) {
          if (uids.includes(id)) pending.current.add.delete(id);
        }
        for (const id of [...pending.current.remove]) {
          if (!uids.includes(id)) pending.current.remove.delete(id);
        }
        const merged = new Set(uids);
        pending.current.add.forEach(id => merged.add(id));
        pending.current.remove.forEach(id => merged.delete(id));
        publish([...merged]);
        setBlockedError(false);
        setBlockedReady(true);
      },
      () => {
        setBlockedError(true);
        setBlockedReady(true);
      }
    );
  }, [publish, reloadKey, uid]);

  const enqueueWrite = useCallback((self: string) => {
    const task = writeChain.current.then(
      () => writeBlockedUids(self, listRef.current),
      () => writeBlockedUids(self, listRef.current)
    );
    writeChain.current = task.then(
      () => undefined,
      () => undefined
    );
    return task;
  }, []);

  const mutate = useCallback(
    async (targetUid: string, action: 'block' | 'unblock') => {
      const self = uid;
      if (!self || !blockTargetAllowed(self, targetUid)) return;
      // Latest block or unblock for this person wins. An older late result
      // must not put the block back after an unblock, or drop a newer block.
      const started = beginBlockWrite(blockWrites.current, targetUid);
      blockWrites.current = started.ledger;
      const writeId = started.writeId;
      if (action === 'block') {
        pending.current.remove.delete(targetUid);
        pending.current.add.add(targetUid);
      } else {
        pending.current.add.delete(targetUid);
        pending.current.remove.add(targetUid);
      }
      const next = nextBlockedUids(listRef.current, targetUid, action);
      publish(next);
      try {
        await enqueueWrite(self);
      } catch (error) {
        if (error instanceof BlockWriteTimeoutError) {
          publish(
            nextBlockedAfterTimeout({
              blocked: listRef.current,
              targetUid,
              outcome: 'timeout',
              action,
            })
          );
          void error.late.then(
            () => {
              if (!isCurrentBlockWrite(blockWrites.current, targetUid, writeId)) return;
              publish(
                nextBlockedAfterTimeout({
                  blocked: listRef.current,
                  targetUid,
                  outcome: 'late-resolve',
                  action,
                })
              );
            },
            () => {
              if (!isCurrentBlockWrite(blockWrites.current, targetUid, writeId)) return;
              if (action === 'block') pending.current.add.delete(targetUid);
              else pending.current.remove.delete(targetUid);
              publish(
                nextBlockedAfterTimeout({
                  blocked: listRef.current,
                  targetUid,
                  outcome: 'late-reject',
                  action,
                })
              );
            }
          );
          throw error;
        }
        if (action === 'block') pending.current.add.delete(targetUid);
        else pending.current.remove.delete(targetUid);
        const revert = action === 'block' ? 'unblock' : 'block';
        publish(nextBlockedUids(listRef.current, targetUid, revert));
        throw error;
      }
    },
    [enqueueWrite, publish, uid]
  );

  const retryBlocked = useCallback(() => {
    setReloadKey(key => key + 1);
  }, []);

  const value = useMemo<BlocksContextValue>(
    () => ({
      blockedUids: blocked,
      blockedReady,
      blockedError,
      retryBlocked,
      blockUser: targetUid => mutate(targetUid, 'block'),
      unblockUser: targetUid => mutate(targetUid, 'unblock'),
    }),
    [blocked, blockedError, blockedReady, mutate, retryBlocked]
  );

  return <BlocksContext.Provider value={value}>{children}</BlocksContext.Provider>;
}

export function useBlocks(): BlocksContextValue {
  const context = useContext(BlocksContext);
  if (!context) throw new Error('useBlocks must be used within BlocksProvider');
  return context;
}

/** Home live chat renders in tests that do not mount BlocksProvider. */
export function useBlocksOptional(): BlocksContextValue | null {
  return useContext(BlocksContext) ?? null;
}

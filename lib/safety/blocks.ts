/**
 * `blocks/{uid}` owner doc. `{ blockedUids, updatedAt }`.
 * The same document iOS writes. The client filters comments locally.
 */

import { doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { BLOCKED_UIDS_MAX, COLLECTIONS } from '@/lib/firebase/collections';
import { db } from '@/lib/firebase/config';
import { blockedCreatorIds } from '@/lib/safety/blockList';
import { BLOCK_WRITE_TIMEOUT_MS, rejectOnTimeout } from '@/lib/safety/timeout';

export { blockedCreatorIds, blockTargetAllowed, nextBlockedUids } from '@/lib/safety/blockList';

function blocksRef(uid: string) {
  return doc(db, COLLECTIONS.blocks, uid);
}

export function subscribeBlockedUids(
  uid: string,
  onChange: (uids: string[]) => void,
  onError?: (error: unknown) => void
): () => void {
  if (!uid) {
    onChange([]);
    return () => undefined;
  }
  return onSnapshot(
    blocksRef(uid),
    snapshot => {
      onChange(blockedCreatorIds(snapshot.data() as { blockedUids?: unknown } | undefined));
    },
    error => {
      console.warn('[blocks] subscribe', error);
      onError?.(error);
    }
  );
}

export async function writeBlockedUids(uid: string, blockedUids: string[]): Promise<void> {
  if (blockedUids.length > BLOCKED_UIDS_MAX) {
    throw new Error('Too many blocked users.');
  }
  await rejectOnTimeout(
    setDoc(
      blocksRef(uid),
      {
        blockedUids,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    ),
    BLOCK_WRITE_TIMEOUT_MS
  );
}

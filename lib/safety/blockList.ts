/**
 * Pure block-list helpers. Firestore IO lives in `lib/safety/blocks.ts`.
 * `blocks/{uid}.blockedUids` is the same list iOS reads and writes.
 */

export function blockedCreatorIds(record: { blockedUids?: unknown } | null | undefined): string[] {
  if (!record || !Array.isArray(record.blockedUids)) return [];
  const ids: string[] = [];
  for (const id of record.blockedUids) {
    if (typeof id === 'string' && id.length > 0 && !ids.includes(id)) ids.push(id);
  }
  return ids;
}

export function blockTargetAllowed(selfUid: string, targetUid: string | null | undefined): boolean {
  if (!selfUid || !targetUid) return false;
  return targetUid !== selfUid;
}

/**
 * A timed-out block stays in the list until that write fails.
 * A timed-out unblock stays off the list until that write fails.
 * `timeout` and `late-resolve` keep the optimistic result.
 * `late-reject` undoes it. `action` defaults to block.
 */
export function nextBlockedAfterTimeout(input: {
  blocked: readonly string[];
  targetUid: string;
  outcome: 'timeout' | 'late-resolve' | 'late-reject';
  action?: 'block' | 'unblock';
}): string[] {
  const action = input.action ?? 'block';
  if (action === 'unblock') {
    if (input.outcome === 'late-reject') {
      if (!input.targetUid || input.blocked.includes(input.targetUid)) return [...input.blocked];
      return [...input.blocked, input.targetUid];
    }
    return input.blocked.filter(id => id !== input.targetUid);
  }
  if (input.outcome === 'late-reject') {
    return input.blocked.filter(id => id !== input.targetUid);
  }
  if (!input.targetUid || input.blocked.includes(input.targetUid)) return [...input.blocked];
  return [...input.blocked, input.targetUid];
}

/**
 * Optimistic list, the list while the late write is still pending, then the
 * list after that write resolves or rejects. The resolve path never drops
 * the author.
 */
export function blockTimeoutFrames(
  before: readonly string[],
  targetUid: string,
  late: 'resolved' | 'rejected'
): string[][] {
  const optimistic = nextBlockedUids(before, targetUid, 'block');
  const pending = nextBlockedAfterTimeout({
    blocked: optimistic,
    targetUid,
    outcome: 'timeout',
  });
  const end = nextBlockedAfterTimeout({
    blocked: pending,
    targetUid,
    outcome: late === 'resolved' ? 'late-resolve' : 'late-reject',
  });
  return [optimistic, pending, end];
}

export type BlockWriteLedger = {
  nextId: number;
  latestByUid: Record<string, number>;
};

/** A new block write for this person. Older late results for them are no longer current. */
export function beginBlockWrite(
  ledger: BlockWriteLedger,
  targetUid: string
): { ledger: BlockWriteLedger; writeId: number } {
  const writeId = ledger.nextId + 1;
  return {
    writeId,
    ledger: {
      nextId: writeId,
      latestByUid: { ...ledger.latestByUid, [targetUid]: writeId },
    },
  };
}

export function isCurrentBlockWrite(
  ledger: BlockWriteLedger,
  targetUid: string,
  writeId: number
): boolean {
  return ledger.latestByUid[targetUid] === writeId;
}

/**
 * Apply a late resolve or reject only when this write is still the latest
 * for that person. An older write leaves the list alone.
 */
export function applyLateBlockWrite(
  state: { ledger: BlockWriteLedger; blocked: readonly string[] },
  input: {
    targetUid: string;
    writeId: number;
    outcome: 'resolve' | 'reject';
    action?: 'block' | 'unblock';
  }
): { ledger: BlockWriteLedger; blocked: string[] } {
  if (!isCurrentBlockWrite(state.ledger, input.targetUid, input.writeId)) {
    return { ledger: state.ledger, blocked: [...state.blocked] };
  }
  return {
    ledger: state.ledger,
    blocked: nextBlockedAfterTimeout({
      blocked: state.blocked,
      targetUid: input.targetUid,
      outcome: input.outcome === 'resolve' ? 'late-resolve' : 'late-reject',
      action: input.action,
    }),
  };
}

/**
 * Optimistic unblock, the list while that write is still pending, then the
 * list after the write resolves or rejects. Timeout keeps them unblocked.
 * Only a current late reject puts them back.
 */
export function unblockTimeoutFrames(
  before: readonly string[],
  targetUid: string,
  late: 'resolved' | 'rejected'
): string[][] {
  const optimistic = nextBlockedUids(before, targetUid, 'unblock');
  const pending = nextBlockedAfterTimeout({
    blocked: optimistic,
    targetUid,
    outcome: 'timeout',
    action: 'unblock',
  });
  const end = nextBlockedAfterTimeout({
    blocked: pending,
    targetUid,
    outcome: late === 'resolved' ? 'late-resolve' : 'late-reject',
    action: 'unblock',
  });
  return [optimistic, pending, end];
}

/** Next `blocks/{uid}.blockedUids` array after a local block or unblock. */
export function nextBlockedUids(
  current: readonly string[],
  targetUid: string,
  action: 'block' | 'unblock'
): string[] {
  const cleaned = current.filter(id => typeof id === 'string' && id.length > 0);
  if (!targetUid) return cleaned;
  if (action === 'unblock') return cleaned.filter(id => id !== targetUid);
  if (cleaned.includes(targetUid)) return cleaned;
  return [...cleaned, targetUid];
}

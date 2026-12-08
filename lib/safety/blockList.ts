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
 * A timed-out block stays in the list until the write itself fails.
 * `timeout` and `late-resolve` keep the author hidden. `late-reject` removes them.
 */
export function nextBlockedAfterTimeout(input: {
  blocked: readonly string[];
  targetUid: string;
  outcome: 'timeout' | 'late-resolve' | 'late-reject';
}): string[] {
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

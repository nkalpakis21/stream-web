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

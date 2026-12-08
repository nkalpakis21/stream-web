/**
 * Denormalized replyCount on top-level comments.
 * Readers treat a missing value as 0. The stored count includes tombstones
 * the web thread still renders and excludes hard-deleted replies.
 */

export function readReplyCount(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return 0;
  return Math.trunc(value);
}

/**
 * A reply the web thread still shows. Tombstones (`deleted: true`) stay on
 * screen as a deleted line. A `deletedAt` timestamp is hidden. Hard-deleted
 * replies are already gone, so they are not in the snapshot.
 */
export function replyCountsTowardTotal(
  data: { deleted?: unknown; deletedAt?: unknown } | null | undefined
): boolean {
  if (!data) return false;
  if (data.deleted === true) return true;
  return !data.deletedAt;
}

export interface ReplyCountSourceDoc {
  id: string;
  data: Record<string, unknown>;
}

export interface ReplyCountUpdate {
  id: string;
  from: number | null;
  replyCount: number;
}

export function isTopLevelComment(data: Record<string, unknown>): boolean {
  return data.parentCommentId == null;
}

/** Planned replyCount writes. Already-correct numbers are omitted (idempotent). */
export function planReplyCountUpdates(docs: readonly ReplyCountSourceDoc[]): ReplyCountUpdate[] {
  const counts = new Map<string, number>();
  const topLevel: ReplyCountSourceDoc[] = [];
  for (const doc of docs) {
    if (isTopLevelComment(doc.data)) {
      topLevel.push(doc);
      continue;
    }
    const parentId = doc.data.parentCommentId;
    if (typeof parentId !== 'string' || !parentId) continue;
    if (!replyCountsTowardTotal(doc.data)) continue;
    counts.set(parentId, (counts.get(parentId) ?? 0) + 1);
  }

  const updates: ReplyCountUpdate[] = [];
  for (const doc of topLevel) {
    const replyCount = counts.get(doc.id) ?? 0;
    const raw = doc.data.replyCount;
    const stored = typeof raw === 'number' && Number.isFinite(raw) ? raw : null;
    if (stored === replyCount) continue;
    updates.push({ id: doc.id, from: stored, replyCount });
  }
  return updates;
}

export const REPLY_COUNT_BATCH_LIMIT = 400;

export function chunkReplyCountUpdates<T>(items: readonly T[], size = REPLY_COUNT_BATCH_LIMIT): T[][] {
  const limit = Math.max(1, Math.trunc(size));
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += limit) {
    chunks.push(items.slice(i, i + limit));
  }
  return chunks;
}

export interface ReplyCountBackfillSummary {
  scanned: number;
  topLevel: number;
  updates: number;
  unchanged: number;
  batches: number;
  dryRun: boolean;
}

const PROJECT_IDS: Record<string, string> = {
  'stream-dev': 'stream-dev-48098',
  dev: 'stream-dev-48098',
  'stream-dev-48098': 'stream-dev-48098',
  'stream-prod': 'stream-prod-864df',
  prod: 'stream-prod-864df',
  production: 'stream-prod-864df',
  'stream-prod-864df': 'stream-prod-864df',
  'stream-web-prod': 'stream-prod-864df',
};

export type ReplyCountBackfillArgs =
  | { ok: true; projectId: string; dryRun: boolean }
  | { ok: false; error: string };

/** `--dry-run` is the default. `--apply` writes. `--project` is required. */
export function parseReplyCountBackfillArgs(argv: readonly string[]): ReplyCountBackfillArgs {
  let projectRaw = '';
  let dryRun = true;
  let sawMode = false;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dry-run') {
      if (sawMode && !dryRun) return { ok: false, error: 'Pass only one of --dry-run or --apply.' };
      sawMode = true;
      dryRun = true;
      continue;
    }
    if (arg === '--apply') {
      if (sawMode && dryRun && argv.includes('--dry-run')) {
        return { ok: false, error: 'Pass only one of --dry-run or --apply.' };
      }
      sawMode = true;
      dryRun = false;
      continue;
    }
    if (arg === '--project') {
      projectRaw = argv[i + 1] ?? '';
      i += 1;
      continue;
    }
    if (arg.startsWith('--project=')) {
      projectRaw = arg.slice('--project='.length);
      continue;
    }
    return { ok: false, error: `Unknown argument: ${arg}` };
  }
  if (argv.includes('--dry-run') && argv.includes('--apply')) {
    return { ok: false, error: 'Pass only one of --dry-run or --apply.' };
  }
  const projectId = PROJECT_IDS[projectRaw.trim().toLowerCase()] ?? projectRaw.trim();
  if (!projectId || !/^[a-z0-9-]+$/.test(projectId)) {
    return { ok: false, error: '--project is required (stream-dev, stream-prod, or a Firebase project id).' };
  }
  return { ok: true, projectId, dryRun };
}

export function formatReplyCountUpdate(update: ReplyCountUpdate): string {
  const from = update.from == null ? 'missing' : String(update.from);
  return `comments/${update.id} replyCount ${from} -> ${update.replyCount}`;
}

export function summarizeReplyCountBackfill(
  docs: readonly ReplyCountSourceDoc[],
  updates: readonly ReplyCountUpdate[],
  dryRun: boolean
): ReplyCountBackfillSummary {
  const topLevel = docs.filter(doc => isTopLevelComment(doc.data)).length;
  const batches = dryRun ? 0 : chunkReplyCountUpdates(updates).length;
  return {
    scanned: docs.length,
    topLevel,
    updates: updates.length,
    unchanged: topLevel - updates.length,
    batches,
    dryRun,
  };
}

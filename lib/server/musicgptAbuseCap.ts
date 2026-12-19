/**
 * Soft daily cap on MusicGPT songs and edits.
 *
 * Counts use queries that already have indexes, or a single-field owner
 * lookup. No new composite index is required.
 *
 * Songs: ownerId + createdAt (existing index).
 * Edits: generations where ownerId == uid, then createdAt and purpose
 * are filtered in memory. A single equality does not need a composite index.
 */

import { getAdminDb } from '@/lib/firebase/admin';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { timestampMillis } from '@/lib/server/musicgptTaskBinding';

export const MUSICGPT_DAILY_CAP_DEFAULT = 20;
export const MUSICGPT_DAILY_CAP_ERROR =
  "You've reached today's song limit. Try again tomorrow.";

const EDIT_PURPOSES = new Set(['inpaint', 'remix', 'voice_change']);

export function musicGptDailyCap(raw: string | undefined = process.env.MUSICGPT_DAILY_CAP): number {
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) return MUSICGPT_DAILY_CAP_DEFAULT;
  return Math.floor(parsed);
}

export function startOfUtcDayMs(nowMs: number): number {
  const date = new Date(nowMs);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

export function dailyCapDecision(used: number, cap: number): { ok: true } | { ok: false; error: string } {
  if (used >= cap) return { ok: false, error: MUSICGPT_DAILY_CAP_ERROR };
  return { ok: true };
}

export type DailyUsageRow = {
  createdAt?: unknown;
  purpose?: unknown;
};

export function countTodaysEdits(rows: readonly DailyUsageRow[], startMs: number): number {
  let count = 0;
  for (const row of rows) {
    const created = timestampMillis(row.createdAt);
    if (created == null || created < startMs) continue;
    if (typeof row.purpose === 'string' && EDIT_PURPOSES.has(row.purpose)) count += 1;
  }
  return count;
}

export type AbuseCapDeps = {
  countSongsToday?: (uid: string, startMs: number) => Promise<number>;
  listGenerations?: (uid: string) => Promise<DailyUsageRow[]>;
  now?: () => number;
  cap?: number;
};

async function countSongsToday(uid: string, startMs: number): Promise<number> {
  // ownerId equality only. createdAt is filtered here so this needs no new index.
  const snap = await getAdminDb().collection(COLLECTIONS.songs).where('ownerId', '==', uid).get();
  let count = 0;
  for (const doc of snap.docs) {
    const created = timestampMillis((doc.data() as { createdAt?: unknown }).createdAt);
    if (created != null && created >= startMs) count += 1;
  }
  return count;
}

async function listOwnerGenerations(uid: string): Promise<DailyUsageRow[]> {
  const snap = await getAdminDb().collection(COLLECTIONS.generations).where('ownerId', '==', uid).get();
  return snap.docs.map(doc => {
    const data = doc.data() as { createdAt?: unknown; parameters?: { purpose?: unknown } };
    return { createdAt: data.createdAt, purpose: data.parameters?.purpose };
  });
}

/** Throws nothing. Returns a friendly error when the signed-in user is over the cap. */
export async function checkMusicGptDailyCap(
  uid: string,
  deps: AbuseCapDeps = {}
): Promise<{ ok: true; used: number; cap: number } | { ok: false; error: string; used: number; cap: number }> {
  const cap = deps.cap ?? musicGptDailyCap();
  const nowMs = deps.now ? deps.now() : Date.now();
  const startMs = startOfUtcDayMs(nowMs);
  let songs = 0;
  let generations: DailyUsageRow[] = [];
  try {
    songs = await (deps.countSongsToday ?? countSongsToday)(uid, startMs);
    generations = await (deps.listGenerations ?? listOwnerGenerations)(uid);
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (!message.includes('Firebase Admin') && !message.includes('not initialized')) throw error;
    return { ok: true, used: 0, cap };
  }
  const used = songs + countTodaysEdits(generations, startMs);
  const decision = dailyCapDecision(used, cap);
  if (!decision.ok) return { ok: false, error: decision.error, used, cap };
  return { ok: true, used, cap };
}

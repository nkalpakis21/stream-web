import { Timestamp } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase/admin';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { SONG_HELPER_DAILY_MESSAGE_CAP } from '@/lib/create/songRules';

export type SongHelperQuotaState = {
  dayKey: string;
  dayCount: number;
};

export function songHelperDayKey(nowMs: number, timeZoneOffsetMinutes = 0): string {
  const shifted = new Date(nowMs - timeZoneOffsetMinutes * 60_000);
  return shifted.toISOString().slice(0, 10);
}

export function nextSongHelperQuota(
  current: SongHelperQuotaState | null,
  nowMs: number,
  timeZoneOffsetMinutes = 0
): { ok: true; state: SongHelperQuotaState; remaining: number } | { ok: false; remaining: 0 } {
  const dayKey = songHelperDayKey(nowMs, timeZoneOffsetMinutes);
  const dayCount = current && current.dayKey === dayKey ? current.dayCount : 0;
  if (dayCount >= SONG_HELPER_DAILY_MESSAGE_CAP) {
    return { ok: false, remaining: 0 };
  }
  return {
    ok: true,
    remaining: SONG_HELPER_DAILY_MESSAGE_CAP - dayCount - 1,
    state: { dayKey, dayCount: dayCount + 1 },
  };
}

export async function reserveSongHelperMessage(
  uid: string,
  timeZoneOffsetMinutes = 0,
  nowMs = Date.now()
): Promise<{ ok: true; remaining: number } | { ok: false; remaining: 0 }> {
  const ref = getAdminDb().collection(COLLECTIONS.songHelperQuota).doc(uid);
  return getAdminDb().runTransaction(async tx => {
    const snap = await tx.get(ref);
    const current = snap.exists
      ? {
          dayKey: String(snap.get('dayKey') ?? ''),
          dayCount: Number(snap.get('dayCount') ?? 0),
        }
      : null;
    const next = nextSongHelperQuota(current, nowMs, timeZoneOffsetMinutes);
    if (!next.ok) return next;
    tx.set(ref, {
      dayKey: next.state.dayKey,
      dayCount: next.state.dayCount,
      expireAt: Timestamp.fromMillis(nowMs + 48 * 60 * 60 * 1000),
      updatedAt: Timestamp.fromMillis(nowMs),
    });
    return { ok: true as const, remaining: next.remaining };
  });
}

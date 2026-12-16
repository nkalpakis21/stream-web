/**
 * GET /api/cron/home-pinned
 *
 * Daily Vercel cron. Authorization: Bearer CRON_SECRET.
 * Writes the top 5 songs by plays over the last 7 days to home/pinned.
 * Declared in vercel.json. Not deployed to production by this change until
 * the web project that tracks this branch is deployed.
 */

import { NextRequest, NextResponse } from 'next/server';
import { isMintSweepAuthorized } from '@/lib/server/mintSweep';
import { writeHomePinned } from '@/lib/server/homePinned';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 60;

export async function GET(request: NextRequest) {
  if (!isMintSweepAuthorized(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const summary = await writeHomePinned();
    return NextResponse.json({
      ok: true,
      songs: summary.songs.length,
      plays: summary.plays,
    });
  } catch (error) {
    console.error('[home-pinned] failed', error instanceof Error ? error.message : 'failed');
    return NextResponse.json({ ok: false, error: 'Pin failed' }, { status: 500 });
  }
}

/**
 * GET /api/cron/stories-expiry
 *
 * Daily Vercel cron. Authorization: Bearer CRON_SECRET.
 * Deletes expired story records and their images. Expired photos already
 * stay out of the row and viewer before this job runs.
 */

import { NextRequest, NextResponse } from 'next/server';
import { isMintSweepAuthorized } from '@/lib/server/mintSweep';
import { cleanupExpiredStories } from '@/lib/server/stories';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 60;

export async function GET(request: NextRequest) {
  if (!isMintSweepAuthorized(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const summary = await cleanupExpiredStories();
    return NextResponse.json({ ok: true, deleted: summary.deleted });
  } catch (error) {
    console.error('[stories-expiry] failed', error instanceof Error ? error.message : 'failed');
    return NextResponse.json({ ok: false, error: 'Cleanup failed' }, { status: 500 });
  }
}

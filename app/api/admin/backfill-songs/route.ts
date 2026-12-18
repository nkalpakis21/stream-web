import { NextRequest } from 'next/server';
import { postAdminBackfillSongs } from '@/lib/server/adminBackfillSongs';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 60;

/** POST /api/admin/backfill-songs. Disabled unless ADMIN_BACKFILL_SECRET is set. */
export async function POST(request: NextRequest) {
  return postAdminBackfillSongs(request);
}

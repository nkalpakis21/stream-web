import { NextRequest } from 'next/server';
import { getSongHelperSessionRoute, postSongHelperSession } from '@/lib/server/songHelperTurn';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  return postSongHelperSession(request);
}

export async function GET(request: NextRequest) {
  return getSongHelperSessionRoute(request);
}

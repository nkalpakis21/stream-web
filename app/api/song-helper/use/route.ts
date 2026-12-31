import { NextRequest } from 'next/server';
import { postSongHelperUse } from '@/lib/server/songHelperTurn';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  return postSongHelperUse(request);
}

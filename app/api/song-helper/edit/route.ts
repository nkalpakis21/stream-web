import { NextRequest } from 'next/server';
import { postSongHelperEdit } from '@/lib/server/songHelperTurn';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  return postSongHelperEdit(request);
}

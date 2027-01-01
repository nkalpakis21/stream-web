import { NextRequest } from 'next/server';
import { postSongHelperTurn } from '@/lib/server/songHelperTurn';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 60;

export async function POST(request: NextRequest) {
  return postSongHelperTurn(request);
}

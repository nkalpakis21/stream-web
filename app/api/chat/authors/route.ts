import { NextRequest } from 'next/server';
import { noStoreJson } from '@/lib/http/noStore';
import { liveChatAuthorIds } from '@/lib/liveChat/shared';
import { liveChatAuthorFaces } from '@/lib/server/liveChat';

export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const fetchCache = 'force-no-store';
export const runtime = 'nodejs';

/**
 * GET /api/chat/authors?ids=uid,uid
 * Public sender names for Home live chat. The public user doc often has no
 * displayName, while Firebase Auth does. Clients cannot read another user's
 * Auth profile, so this returns displayName, handle, and photoURL.
 */
export async function GET(request: NextRequest) {
  const ids = liveChatAuthorIds(request.nextUrl.searchParams.get('ids'));
  if (ids.length === 0) return noStoreJson({ authors: {} });
  try {
    return noStoreJson({ authors: await liveChatAuthorFaces(ids) });
  } catch (error) {
    console.error('[live-chat] authors', error instanceof Error ? error.message : 'failed');
    return noStoreJson({ authors: {} });
  }
}

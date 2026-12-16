import { NextRequest } from 'next/server';
import { errorResponse, requireUser } from '@/lib/api/requireAuth';
import { noStoreJson } from '@/lib/http/noStore';
import { liveChatSession } from '@/lib/server/liveChat';

export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const fetchCache = 'force-no-store';
export const runtime = 'nodejs';

/**
 * GET /api/chat/session
 * Authors this viewer must not see (blocks either way), liked message ids,
 * and whether the viewer is an admin who can remove a message.
 */
export async function GET(request: NextRequest) {
  try {
    const uid = await requireUser(request);
    return noStoreJson(await liveChatSession(uid));
  } catch (error) {
    return errorResponse(error);
  }
}

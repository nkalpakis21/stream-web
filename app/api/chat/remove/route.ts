import { NextRequest } from 'next/server';
import { errorResponse, requireUser } from '@/lib/api/requireAuth';
import { noStoreJson } from '@/lib/http/noStore';
import { removeLiveChatMessage } from '@/lib/server/liveChat';

export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const fetchCache = 'force-no-store';
export const runtime = 'nodejs';

function notFound() {
  return noStoreJson({ error: 'Not found' }, 404);
}

/**
 * POST /api/chat/remove
 * Body: { messageId }
 * Admin uid list only. A miss is 404. The message disappears for everyone.
 */
export async function POST(request: NextRequest) {
  try {
    const uid = await requireUser(request);
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return notFound();
    }
    const record = body && typeof body === 'object' ? (body as { messageId?: unknown }) : {};
    const messageId = typeof record.messageId === 'string' ? record.messageId : '';
    await removeLiveChatMessage(uid, messageId);
    return noStoreJson({ removed: true });
  } catch (error) {
    const response = errorResponse(error);
    if (response.status === 404) return notFound();
    return response;
  }
}

import { NextRequest } from 'next/server';
import { errorResponse, HttpError, requireUser } from '@/lib/api/requireAuth';
import { noStoreJson } from '@/lib/http/noStore';
import { reportLiveChatMessage } from '@/lib/server/liveChat';

export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const fetchCache = 'force-no-store';
export const runtime = 'nodejs';

/**
 * POST /api/chat/report
 * Body: { messageId, reason, note? }
 * The third distinct report hides the message for everyone.
 */
export async function POST(request: NextRequest) {
  try {
    const uid = await requireUser(request);
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new HttpError(400, 'could_not_send');
    }
    const record = body && typeof body === 'object'
      ? (body as { messageId?: unknown; reason?: unknown; note?: unknown })
      : {};
    const messageId = typeof record.messageId === 'string' ? record.messageId : '';
    const result = await reportLiveChatMessage(uid, messageId, record.reason, record.note);
    return noStoreJson(result, 201);
  } catch (error) {
    return errorResponse(error);
  }
}

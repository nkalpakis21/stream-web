import { NextRequest } from 'next/server';
import { errorResponse, HttpError, requireUser } from '@/lib/api/requireAuth';
import { noStoreJson } from '@/lib/http/noStore';
import { clientMessage, sendLiveChatMessage } from '@/lib/server/liveChat';

export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const fetchCache = 'force-no-store';
export const runtime = 'nodejs';

/**
 * POST /api/chat/send
 * Auth required. Body: { text, replyToId? }
 * Blocklist and a hidden 30-per-minute cap. Over the cap, a generic error.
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
    const record = body && typeof body === 'object' ? (body as { text?: unknown; replyToId?: unknown }) : {};
    const text = typeof record.text === 'string' ? record.text : '';
    const replyToId = typeof record.replyToId === 'string' && record.replyToId ? record.replyToId : null;
    const message = await sendLiveChatMessage(uid, text, replyToId);
    return noStoreJson({ message: clientMessage(message) }, 201);
  } catch (error) {
    return errorResponse(error);
  }
}

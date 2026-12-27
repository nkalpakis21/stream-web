import { NextRequest } from 'next/server';
import { errorResponse, HttpError, requireUser } from '@/lib/api/requireAuth';
import { noStoreJson } from '@/lib/http/noStore';
import { platformFromRequest } from '@/lib/funnel/platform';
import { readStoriesEnabled } from '@/lib/server/storiesFlag';
import { reportStory } from '@/lib/server/stories';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(
  request: NextRequest,
  context: { params: { id: string } }
) {
  try {
    const enabled = await readStoriesEnabled();
    if (!enabled) throw new HttpError(404, 'Not found');
    const uid = await requireUser(request);
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new HttpError(400, 'Invalid JSON body');
    }
    const record = body && typeof body === 'object' ? (body as { reason?: unknown; note?: unknown }) : {};
    const result = await reportStory({
      uid,
      storyId: context.params.id,
      reason: record.reason,
      note: record.note,
      platform: platformFromRequest(request),
    });
    return noStoreJson(result, 201);
  } catch (error) {
    return errorResponse(error);
  }
}

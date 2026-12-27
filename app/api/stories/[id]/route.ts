import { NextRequest } from 'next/server';
import { errorResponse, HttpError, requireUser } from '@/lib/api/requireAuth';
import { noStoreJson } from '@/lib/http/noStore';
import { platformFromRequest } from '@/lib/funnel/platform';
import { readStoriesEnabled } from '@/lib/server/storiesFlag';
import { deleteOwnStory } from '@/lib/server/stories';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function DELETE(
  request: NextRequest,
  context: { params: { id: string } }
) {
  try {
    const enabled = await readStoriesEnabled();
    if (!enabled) throw new HttpError(404, 'Not found');
    const uid = await requireUser(request);
    await deleteOwnStory(uid, context.params.id, platformFromRequest(request));
    return noStoreJson({ deleted: true });
  } catch (error) {
    return errorResponse(error);
  }
}

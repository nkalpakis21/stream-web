import { NextRequest } from 'next/server';
import { errorResponse, HttpError, requireUser } from '@/lib/api/requireAuth';
import { noStoreJson } from '@/lib/http/noStore';
import { readStoriesEnabled } from '@/lib/server/storiesFlag';
import { adminRemoveStory } from '@/lib/server/stories';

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
    await adminRemoveStory(uid, context.params.id);
    return noStoreJson({ removed: true });
  } catch (error) {
    return errorResponse(error);
  }
}

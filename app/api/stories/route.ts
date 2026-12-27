import { NextRequest } from 'next/server';
import { errorResponse, HttpError, requireUser } from '@/lib/api/requireAuth';
import { noStoreJson } from '@/lib/http/noStore';
import { platformFromRequest } from '@/lib/funnel/platform';
import { verifiedViewerIdFromRequest } from '@/lib/server/viewer';
import { readStoriesEnabled } from '@/lib/server/storiesFlag';
import { isFirebaseAdminConfigured } from '@/lib/firebase/admin';
import { listStoriesFeed, postStory, recordStoryPostFailed } from '@/lib/server/stories';

export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const fetchCache = 'force-no-store';
export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  try {
    const enabled = await readStoriesEnabled();
    if (!enabled) return noStoreJson({ enabled: false, row: [], ownArtists: [], seenStoryIds: [] });
    if (!isFirebaseAdminConfigured()) {
      return noStoreJson({ enabled: true, row: [], ownArtists: [], seenStoryIds: [] });
    }
    const viewerId = await verifiedViewerIdFromRequest(request);
    const feed = await listStoriesFeed(viewerId);
    return noStoreJson({ enabled: true, ...feed });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  let uid: string | null = null;
  let artistId: string | undefined;
  const platform = platformFromRequest(request);
  try {
    const enabled = await readStoriesEnabled();
    if (!enabled) throw new HttpError(404, 'Not found');
    uid = await requireUser(request);
    const form = await request.formData().catch(() => null);
    const file = form?.get('file');
    const rawArtist = form?.get('artistId');
    artistId = typeof rawArtist === 'string' ? rawArtist : undefined;
    if (!file || typeof file === 'string') throw new HttpError(400, 'An image file is required.');
    const bytes = Buffer.from(await file.arrayBuffer());
    const story = await postStory({
      uid,
      artistId: artistId ?? '',
      text: form?.get('text'),
      bytes,
      platform,
    });
    return noStoreJson({ story }, 201);
  } catch (error) {
    if (uid) recordStoryPostFailed(uid, artistId, platform);
    return errorResponse(error);
  }
}

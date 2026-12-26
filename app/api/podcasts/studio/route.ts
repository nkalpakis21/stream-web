import { NextRequest } from 'next/server';
import { listOwnerEpisodes, listOwnerSeries } from '@/lib/server/podcastsAdmin';
import { errorResponse, noStoreJson, requirePodcastUser } from '@/lib/server/podcastHttp';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  try {
    const uid = await requirePodcastUser(request);
    const [series, episodes] = await Promise.all([listOwnerSeries(uid), listOwnerEpisodes(uid)]);
    return noStoreJson({ series, episodes });
  } catch (error) {
    return errorResponse(error);
  }
}

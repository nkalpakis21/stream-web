import { NextRequest } from 'next/server';
import { recordFunnelEvent } from '@/lib/server/funnel';
import { platformFromRequest } from '@/lib/funnel/platform';
import { publicEpisode, retryEpisode } from '@/lib/server/podcastsAdmin';
import { enqueuePodcastGeneration } from '@/lib/server/podcastGenerate';
import { errorResponse, noStoreJson, requirePodcastUser } from '@/lib/server/podcastHttp';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 300;

export async function POST(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const uid = await requirePodcastUser(request);
    const episode = await retryEpisode(uid, params.id);
    recordFunnelEvent(
      uid,
      'podcast_generation_started',
      { episodeId: episode.id, seriesId: episode.seriesId },
      platformFromRequest(request)
    );
    enqueuePodcastGeneration(request, episode.id);
    return noStoreJson({ episode: publicEpisode(episode) }, 202);
  } catch (error) {
    return errorResponse(error);
  }
}

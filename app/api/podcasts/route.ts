import { NextRequest } from 'next/server';
import { listPublicReadyEpisodes, listPublicSeries, publicEpisode } from '@/lib/server/podcastsAdmin';
import { errorResponse, noStoreJson, requirePodcastsEnabled } from '@/lib/server/podcastHttp';
import { readPodcastsEnabled } from '@/lib/server/podcastsFlag';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET() {
  try {
    const enabled = await readPodcastsEnabled();
    if (!enabled) {
      return noStoreJson({ enabled: false, series: [], episodes: [] });
    }
    try {
      const [series, episodes] = await Promise.all([listPublicSeries(), listPublicReadyEpisodes()]);
      return noStoreJson({
        enabled: true,
        series,
        episodes: episodes.map(publicEpisode),
      });
    } catch {
      return noStoreJson({ enabled: true, series: [], episodes: [] });
    }
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    await requirePodcastsEnabled();
    return noStoreJson({ error: 'Use /api/podcasts/series or /api/podcasts/episodes' }, 405);
  } catch (error) {
    return errorResponse(error);
  }
}

import { NextRequest } from 'next/server';
import {
  canReadSeries,
  deleteSeries,
  getSeries,
  listSeriesEpisodes,
  publicEpisode,
  updateSeries,
} from '@/lib/server/podcastsAdmin';
import {
  errorResponse,
  HttpError,
  noStoreJson,
  podcastViewerId,
  requirePodcastsEnabled,
  requirePodcastUser,
} from '@/lib/server/podcastHttp';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    await requirePodcastsEnabled();
    const viewerId = await podcastViewerId(request);
    const series = await getSeries(params.id);
    if (!series || !canReadSeries(series, viewerId)) {
      throw new HttpError(404, 'Series not found.');
    }
    const episodes = await listSeriesEpisodes(series.id, viewerId);
    return noStoreJson({ series, episodes: episodes.map(publicEpisode) });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const uid = await requirePodcastUser(request);
    const body = (await request.json()) as Record<string, unknown>;
    const series = await updateSeries(uid, params.id, body);
    return noStoreJson({ series });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const uid = await requirePodcastUser(request);
    await deleteSeries(uid, params.id);
    return noStoreJson({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}

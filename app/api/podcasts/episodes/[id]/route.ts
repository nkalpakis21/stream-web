import { NextRequest } from 'next/server';
import {
  canReadEpisode,
  deleteEpisode,
  getEpisode,
  incrementEpisodePlay,
  publicEpisode,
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
    const episode = await getEpisode(params.id);
    if (!episode || !canReadEpisode(episode, viewerId)) {
      throw new HttpError(404, 'Episode not found.');
    }
    const payload =
      episode.createdBy === viewerId ? episode : publicEpisode(episode);
    return noStoreJson({ episode: payload });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    await requirePodcastsEnabled();
    const body = (await request.json().catch(() => ({}))) as { playCount?: unknown };
    if (body.playCount !== 'increment') {
      throw new HttpError(400, 'Unsupported update.');
    }
    await incrementEpisodePlay(params.id);
    return noStoreJson({ ok: true });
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
    await deleteEpisode(uid, params.id);
    return noStoreJson({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}

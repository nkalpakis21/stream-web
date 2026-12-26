import { NextRequest } from 'next/server';
import { createSeries, listOwnerSeries } from '@/lib/server/podcastsAdmin';
import { generateAndStorePodcastCover } from '@/lib/server/podcastCover';
import { getAdminDb } from '@/lib/firebase/admin';
import { PODCAST_SERIES_COLLECTION } from '@/lib/podcasts/model';
import {
  errorResponse,
  noStoreJson,
  requirePodcastUser,
} from '@/lib/server/podcastHttp';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  try {
    const uid = await requirePodcastUser(request);
    const series = await listOwnerSeries(uid);
    return noStoreJson({ series });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const uid = await requirePodcastUser(request);
    const body = (await request.json()) as Record<string, unknown>;
    const series = await createSeries(uid, body);
    try {
      const coverUrl = await generateAndStorePodcastCover({
        kind: 'series',
        id: series.id,
        title: series.title,
        topic: series.description || series.title,
        seriesTitle: series.title,
      });
      await getAdminDb().collection(PODCAST_SERIES_COLLECTION).doc(series.id).update({ coverUrl });
      series.coverUrl = coverUrl;
    } catch (error) {
      console.error('[podcast series] cover', error instanceof Error ? error.message : error);
    }
    return noStoreJson({ series }, 201);
  } catch (error) {
    return errorResponse(error);
  }
}

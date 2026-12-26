import { NextRequest } from 'next/server';
import { errorResponse, HttpError, requireUser } from '@/lib/server/auth';
import { verifiedViewerIdFromRequest } from '@/lib/server/viewer';
import { noStoreJson } from '@/lib/http/noStore';
import { readPodcastsEnabled } from '@/lib/server/podcastsFlag';

export async function requirePodcastsEnabled(): Promise<void> {
  if (!(await readPodcastsEnabled())) {
    throw new HttpError(404, 'Not found');
  }
}

export async function podcastViewerId(request: NextRequest): Promise<string | null> {
  try {
    return await verifiedViewerIdFromRequest(request);
  } catch {
    return null;
  }
}

export async function requirePodcastUser(request: NextRequest): Promise<string> {
  await requirePodcastsEnabled();
  return requireUser(request);
}

export { errorResponse, HttpError, noStoreJson };

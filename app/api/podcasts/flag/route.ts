import { noStoreJson } from '@/lib/http/noStore';
import { readPodcastsEnabled } from '@/lib/server/podcastsFlag';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET() {
  const enabled = await readPodcastsEnabled();
  return noStoreJson({ podcastsEnabled: enabled });
}

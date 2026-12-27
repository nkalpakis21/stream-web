import { noStoreJson } from '@/lib/http/noStore';
import { readStoriesEnabled } from '@/lib/server/storiesFlag';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET() {
  const enabled = await readStoriesEnabled();
  return noStoreJson({ storiesEnabled: enabled });
}

import { noStoreJson } from '@/lib/http/noStore';
import { readSongHelperEnabled } from '@/lib/server/songHelperFlag';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET() {
  const enabled = await readSongHelperEnabled();
  return noStoreJson({ songHelperEnabled: enabled });
}

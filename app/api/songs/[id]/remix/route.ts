import { NextRequest } from 'next/server';
import { errorResponse, HttpError, requireUser } from '@/lib/api/requireAuth';
import { platformFromRequest } from '@/lib/funnel/platform';
import { noStoreJson } from '@/lib/http/noStore';
import { startSongRemix } from '@/lib/server/songEdit';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** Owner-only Remix V2. Overwrites the song in place when the webhook lands. */
export async function POST(request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const uid = await requireUser(request);
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return noStoreJson({ error: 'Invalid request' }, 400);
    const result = await startSongRemix({
      songId: params.id,
      uid,
      prompt: body.prompt,
      lyrics: body.lyrics,
      musicStyle: body.musicStyle ?? body.music_style,
      promptIntensity: body.promptIntensity ?? body.prompt_intensity,
      uniqueness: body.uniqueness,
      platform: platformFromRequest(request),
    });
    return noStoreJson({ ok: true, ...result });
  } catch (error) {
    if (error instanceof HttpError) return errorResponse(error);
    console.error('[API /songs/[id]/remix]', error instanceof Error ? error.message : 'failed');
    return noStoreJson({ error: "Couldn't remix that song." }, 500);
  }
}

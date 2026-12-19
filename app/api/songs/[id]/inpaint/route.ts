import { NextRequest } from 'next/server';
import { errorResponse, HttpError, requireUser } from '@/lib/api/requireAuth';
import { platformFromRequest } from '@/lib/funnel/platform';
import { noStoreJson } from '@/lib/http/noStore';
import { startSongInpaint } from '@/lib/server/songEdit';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** Owner-only inpaint. Overwrites the song in place when the webhook lands. */
export async function POST(request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const uid = await requireUser(request);
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return noStoreJson({ error: 'Invalid request' }, 400);
    const result = await startSongInpaint({
      songId: params.id,
      uid,
      replaceStartAt: body.replaceStartAt ?? body.replace_start_at,
      replaceEndAt: body.replaceEndAt ?? body.replace_end_at,
      prompt: body.prompt,
      lyrics: body.lyrics,
      lyricsSectionToReplace: body.lyricsSectionToReplace ?? body.lyrics_section_to_replace,
      platform: platformFromRequest(request),
    });
    return noStoreJson({ ok: true, ...result });
  } catch (error) {
    if (error instanceof HttpError) return errorResponse(error);
    console.error('[API /songs/[id]/inpaint]', error instanceof Error ? error.message : 'failed');
    return noStoreJson({ error: "Couldn't fix that section." }, 500);
  }
}

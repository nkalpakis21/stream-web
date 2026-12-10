/**
 * GET /api/songs/[id]/token-metadata
 *
 * Returns Metaplex-compatible off-chain metadata JSON for a song token.
 * Used as the URI when minting SPL tokens.
 */

import { NextRequest } from 'next/server';
import { noStoreJson } from '@/lib/http/noStore';
import { adminGetSong, adminGetSongVersions } from '@/lib/server/songsAdmin';
import { verifiedViewerIdFromRequest } from '@/lib/server/viewer';
import { shareGateForAudience } from '@/lib/songs/shareCard';
import { songIsVisible } from '@/lib/songs/visibility';
import { getArtistCardContext } from '@/lib/server/artistDisplay';
import { coverIsPublic, isCoverModerationEnabled } from '@/lib/covers/moderation';
import { resolveCoverPoster } from '@/lib/covers/resolve';

export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const fetchCache = 'force-no-store';

export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const songId = params.id?.trim();
    if (!songId) return noStoreJson({ error: 'Song not found' }, 404);
    const [viewerId, song] = await Promise.all([
      verifiedViewerIdFromRequest(request),
      adminGetSong(songId),
    ]);

    if (!songIsVisible(song, viewerId)) {
      return noStoreJson({ error: 'Song not found' }, 404);
    }
    const owner = typeof viewerId === 'string' && viewerId.length > 0 && song.ownerId === viewerId;
    if (!owner) {
      const versions = await adminGetSongVersions(song.id || songId);
      if (shareGateForAudience(song, viewerId, versions) !== 'public') {
        return noStoreJson({ error: 'Song not found' }, 404);
      }
    }

    const { displays } = await getArtistCardContext([song.artistId]);
    const artist = displays.get(song.artistId) ?? null;
    const baseUrl =
      process.env.NEXT_PUBLIC_APP_URL || 'https://streamstar.xyz';
    const songUrl = `${baseUrl}/songs/${songId}`;

    const moderationOn = isCoverModerationEnabled();
    const coverPath = coverIsPublic(song, moderationOn)
      ? resolveCoverPoster(song)
      : artist?.photoUrl ?? null;
    const imageUrl = coverPath
      ? coverPath.startsWith('http')
        ? coverPath
        : `${baseUrl}${coverPath}`
      : undefined;

    const symbolSuffix = songId.replace(/[^a-zA-Z0-9]/g, '').slice(0, 3);
    const symbol = `STRM${symbolSuffix}`.slice(0, 6);

    const metadata = {
      name: song.title || 'Stream Song',
      symbol,
      description: `Token for "${song.title}" by ${artist?.name || 'Unknown Artist'}. Created on Streamstar.`,
      image: imageUrl || `${baseUrl}/icon-512x512.png`,
      external_url: songUrl,
    };

    return noStoreJson(metadata);
  } catch (error) {
    console.error('[API /songs/[id]/token-metadata] Error:', error);
    return noStoreJson({ error: 'Song not found' }, 404);
  }
}

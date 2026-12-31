'use client';

import { EmptyAction } from '@/components/states/EmptyAction';
import { useSongHelperEnabled } from '@/hooks/useSongHelperEnabled';
import { SONG_HELPER_COPY, makeASongLabel } from '@/lib/songHelper/copy';

export function ArtistCreateSongAction({
  artistId,
  artistName,
}: {
  artistId: string;
  artistName: string;
}) {
  const { enabled } = useSongHelperEnabled();
  const href = enabled
    ? `/dashboard?tab=songs&new=1&artistId=${encodeURIComponent(artistId)}&helper=1`
    : `/dashboard?tab=songs&new=1&artistId=${encodeURIComponent(artistId)}`;
  return (
    <div aria-label={enabled ? makeASongLabel(artistName) : undefined}>
      <EmptyAction
        message="No songs yet."
        href={href}
        label={enabled ? SONG_HELPER_COPY.makeASong : 'Create song'}
      />
    </div>
  );
}

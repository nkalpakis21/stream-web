'use client';

import Link from 'next/link';
import { useSongHelperEnabled } from '@/hooks/useSongHelperEnabled';
import { SONG_HELPER_COPY, makeANewVersionLabel } from '@/lib/songHelper/copy';

export function MakeNewVersionButton({
  songId,
  songTitle,
  artistId,
  sessionId,
}: {
  songId: string;
  songTitle: string;
  artistId: string;
  sessionId?: string | null;
}) {
  const { enabled } = useSongHelperEnabled();
  if (!enabled) return null;
  const params = new URLSearchParams({
    tab: 'songs',
    new: '1',
    artistId,
    helper: '1',
    fromSong: songId,
    fromTitle: songTitle,
  });
  if (sessionId) params.set('helperSession', sessionId);
  return (
    <div className="flex flex-col gap-1">
      <Link
        href={`/dashboard?${params.toString()}`}
        aria-label={makeANewVersionLabel(songTitle)}
        className="inline-flex min-h-11 items-center justify-center rounded-xl bg-[#E8E6F2] px-4 text-sm font-semibold text-[#0A0A10]"
      >
        {SONG_HELPER_COPY.makeANewVersion}
      </Link>
      <p className="text-xs text-[#8B8896]">Makes a new song. The original stays as it is.</p>
    </div>
  );
}

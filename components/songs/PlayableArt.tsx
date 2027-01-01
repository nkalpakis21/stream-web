'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useSongPlayer } from '@/components/songs/SongPlayerProvider';
import { CoverMedia, type CoverPlayback } from '@/components/media/CoverMedia';
import {
  coverFieldsFromSong,
  playerCoverPayload,
  type CoverFields,
} from '@/lib/covers/resolve';
import { reportSharePagePlay } from '@/lib/analytics/sharePlay';
import { getSongVersions } from '@/lib/services/songs';
import { playableAudioUrl } from '@/lib/songs/audioAvailability';

function formatClock(total: number): string {
  const sec = Math.max(0, Math.floor(total));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

interface PlayableArtProps {
  songId: string;
  title: string;
  artistName: string;
  artistId?: string;
  cover: CoverFields;
  playback?: CoverPlayback;
  audioUrl?: string | null;
  durationSeconds?: number | null;
  href?: string;
  className?: string;
  /** Set on /songs/[id] so a start is a share-page play. */
  sharePage?: boolean;
  /** Initials when moderation hides the cover and the artist has no face. */
  emptyInitials?: string | null;
  /** Discover grid: 8px corners and a smaller play control. */
  compact?: boolean;
  /**
   * Cover click plays through the overlay button, even when the art also has a song link.
   * Set false only when clicking the cover navigates and does not play.
   */
  playsOnCoverClick?: boolean;
}

export function PlayableArt({
  songId,
  title,
  artistName,
  artistId,
  cover,
  playback = 'visibility',
  audioUrl: audioUrlProp,
  durationSeconds = null,
  href,
  className = '',
  sharePage = false,
  emptyInitials = null,
  compact = false,
  playsOnCoverClick = true,
}: PlayableArtProps) {
  const playOnArt = playsOnCoverClick;
  const radius = compact ? 'rounded-[8px]' : 'rounded-cover';
  const coverSizes = compact ? '(max-width: 640px) 25vw, 16vw' : '(max-width: 768px) 50vw, 25vw';
  const { play, nowPlaying, isPlaying, togglePlayPause } = useSongPlayer();
  const [resolvedAudio, setResolvedAudio] = useState<string | null>(audioUrlProp ?? null);
  const [loading, setLoading] = useState(false);
  const coverFields = coverFieldsFromSong(cover);

  const isCurrent = Boolean(
    (nowPlaying?.songId && nowPlaying.songId === songId) ||
      (nowPlaying?.audioUrl && resolvedAudio && nowPlaying.audioUrl === resolvedAudio)
  );
  const showPause = Boolean(isCurrent && isPlaying);
  const playingCover = Boolean(isCurrent && isPlaying);
  const clock =
    durationSeconds != null && Number.isFinite(durationSeconds) && durationSeconds > 0
      ? formatClock(durationSeconds)
      : null;

  const startPlayback = async () => {
    setLoading(true);
    try {
      let url: string | null = null;
      try {
        const versions = await getSongVersions(songId);
        url = versions.length > 0 ? playableAudioUrl(versions) : audioUrlProp ?? resolvedAudio;
      } catch {
        url = audioUrlProp ?? resolvedAudio;
      }
      setResolvedAudio(url);
      if (!url) return;
      play({
        songId,
        songTitle: title,
        artistName,
        artistId,
        ...playerCoverPayload(coverFields),
        audioUrl: url,
      });
      if (sharePage) reportSharePagePlay(songId, artistId);
    } finally {
      setLoading(false);
    }
  };

  const onPlay = () => {
    if (isCurrent) {
      togglePlayPause();
      return;
    }
    const immediate = (audioUrlProp ?? resolvedAudio)?.trim() || '';
    if (immediate) {
      play({
        songId,
        songTitle: title,
        artistName,
        artistId,
        ...playerCoverPayload(coverFields),
        audioUrl: immediate,
      });
      if (sharePage) reportSharePagePlay(songId, artistId);
      return;
    }
    void startPlayback();
  };

  return (
    <div
      className={`${radius} ${className}`}
      style={playingCover ? { boxShadow: '0 0 0 2px var(--accent)' } : undefined}
    >
      <div className={`relative aspect-square overflow-hidden ${radius}`}>
        {playOnArt ? (
          <button
            type="button"
            onClick={onPlay}
            className="absolute inset-0"
            aria-label={showPause ? `Pause ${title}` : `Play ${title}`}
          >
            <CoverMedia
              cover={coverFields}
              title={title}
              playback={playback}
              sizes={coverSizes}
              rounded={radius}
              emptyInitials={emptyInitials}
            />
          </button>
        ) : href ? (
          <Link href={href} className="absolute inset-0" aria-label={`${title} by ${artistName}`}>
            <CoverMedia
              cover={coverFields}
              title={title}
              playback={playback}
              sizes={coverSizes}
              rounded={radius}
              emptyInitials={emptyInitials}
            />
          </Link>
        ) : (
          <CoverMedia
            cover={coverFields}
            title={title}
            playback={playback}
            sizes={coverSizes}
            rounded={radius}
            emptyInitials={emptyInitials}
          />
        )}

        {playOnArt ? (
          <button
            type="button"
            onClick={onPlay}
            className={`song-play-orb absolute inset-0 z-10 m-auto flex items-center justify-center bg-black/55 text-white shadow-lg ${
              compact ? 'h-8 w-8' : 'h-12 w-12'
            }`}
            aria-label={showPause ? `Pause ${title}` : `Play ${title}`}
          >
            {loading ? (
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
            ) : showPause ? (
              <svg className={compact ? 'h-4 w-4' : 'h-6 w-6'} fill="currentColor" viewBox="0 0 24 24">
                <path d="M6 4h4v16H6V4zm8 0h4v16h-4V4z" />
              </svg>
            ) : (
              <svg className={`${compact ? 'h-4 w-4' : 'h-6 w-6'} ml-0.5`} fill="currentColor" viewBox="0 0 24 24">
                <path d="M8 5v14l11-7z" />
              </svg>
            )}
          </button>
        ) : null}

        {clock && !compact ? (
          <span className="absolute bottom-2 right-2 z-10 rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-white">
            {clock}
          </span>
        ) : null}
      </div>
    </div>
  );
}

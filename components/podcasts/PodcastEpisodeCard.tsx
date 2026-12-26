'use client';

import Link from 'next/link';
import { Pause, Play } from 'lucide-react';
import { useSongPlayer } from '@/components/songs/SongPlayerProvider';
import type { PodcastEpisode } from '@/lib/podcasts/model';
import { formatDurationBadge } from '@/lib/podcasts/model';
import { episodeCardSubtitle } from '@/lib/podcasts/present';
import { PODCASTS_NOW_PLAYING } from '@/lib/podcasts/copy';
import { playPodcastEpisode } from './playPodcast';
import './podcasts.css';

export function PodcastEpisodeCard({
  episode,
  source,
}: {
  episode: PodcastEpisode;
  source: string;
}) {
  const { play, nowPlaying, isPlaying, togglePlayPause } = useSongPlayer();
  const active = nowPlaying?.mediaType === 'podcast' && nowPlaying.episodeId === episode.id;
  const playing = Boolean(active && isPlaying);

  return (
    <article className="pod-card">
      <div className="pod-cover">
        <Link href={`/podcasts/episodes/${episode.id}`} aria-label={episode.title}>
          {episode.coverUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={episode.coverUrl} alt="" />
          ) : (
            <span className="pod-cover-fallback">{episode.title.slice(0, 1)}</span>
          )}
        </Link>
        {playing ? <span className="pod-now">{PODCASTS_NOW_PLAYING}</span> : null}
        <span className="pod-dur">{formatDurationBadge(episode.durationSec)}</span>
        <button
          type="button"
          className="pod-orb"
          aria-label={playing ? `Pause ${episode.title}` : `Play ${episode.title}`}
          onClick={() => {
            if (active) {
              togglePlayPause();
              return;
            }
            playPodcastEpisode(play, episode, source);
          }}
        >
          <span className="pod-orb-face">
            {playing ? <Pause size={16} aria-hidden /> : <Play size={16} aria-hidden />}
          </span>
        </button>
      </div>
      <Link href={`/podcasts/episodes/${episode.id}`} className="pod-title">
        {episode.title}
      </Link>
      <p className="pod-sub">{episodeCardSubtitle(episode)}</p>
    </article>
  );
}

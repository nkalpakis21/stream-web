'use client';

import Link from 'next/link';
import { Pause, Play } from 'lucide-react';
import { SongStageScrubber } from '@/components/songs/SongStageScrubber';
import { useSongPlayer } from '@/components/songs/SongPlayerProvider';
import type { PodcastEpisode } from '@/lib/podcasts/model';
import { hostsSubtitle, playbackRateLabel } from '@/lib/podcasts/model';
import { playPodcastEpisode } from './playPodcast';
import './podcasts.css';

export function PodcastEpisodeStage({ episode }: { episode: PodcastEpisode }) {
  const {
    play,
    nowPlaying,
    isPlaying,
    togglePlayPause,
    skipBy,
    playbackRate,
    cyclePlaybackRate,
  } = useSongPlayer();
  const active = nowPlaying?.episodeId === episode.id;
  const playing = Boolean(active && isPlaying);

  return (
    <div className="pod-page">
      <div className="pod-cover" style={{ maxWidth: 320, margin: '0 auto' }}>
        {episode.coverUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={episode.coverUrl} alt="" />
        ) : (
          <span className="pod-cover-fallback">{episode.title.slice(0, 1)}</span>
        )}
      </div>
      <SongStageScrubber songId={episode.id} durationSeconds={episode.durationSec} />
      <div className="pod-stage-controls">
        <button
          type="button"
          className="pod-skip"
          aria-label="Skip back 15 seconds"
          onClick={() => skipBy(-15)}
        >
          −15s
        </button>
        <button
          type="button"
          className="listen-btn-primary song-stage-play"
          aria-label={playing ? `Pause ${episode.title}` : `Play ${episode.title}`}
          onClick={() => {
            if (active) togglePlayPause();
            else playPodcastEpisode(play, episode, 'episode');
          }}
        >
          {playing ? <Pause className="h-5 w-5" /> : <Play className="ml-0.5 h-5 w-5" />}
        </button>
        <button
          type="button"
          className="pod-skip"
          aria-label="Skip forward 15 seconds"
          onClick={() => skipBy(15)}
        >
          +15s
        </button>
        <button
          type="button"
          className="pod-speed"
          aria-label={`Playback speed, ${playbackRateLabel(playbackRate)}`}
          onClick={() => cyclePlaybackRate()}
        >
          {playbackRateLabel(playbackRate)}
        </button>
      </div>
      <h1 style={{ marginTop: 20 }}>{episode.title}</h1>
      <p>
        <Link href={`/podcasts/${episode.seriesId}`}>{episode.seriesTitle}</Link>
      </p>
      <p className="pod-sub">{hostsSubtitle(episode.hostNames)}</p>
      <p>{episode.topicPrompt}</p>
    </div>
  );
}

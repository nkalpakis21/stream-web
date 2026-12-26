'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { Pause, Play } from 'lucide-react';
import { usePodcastsEnabled } from '@/hooks/usePodcastsEnabled';
import { useSongPlayer } from '@/components/songs/SongPlayerProvider';
import type { PodcastEpisode, PodcastSeries } from '@/lib/podcasts/model';
import { formatDurationBadge, hostsSubtitle } from '@/lib/podcasts/model';
import { playPodcastEpisode } from '@/components/podcasts/playPodcast';
import '@/components/podcasts/podcasts.css';

export default function PodcastSeriesPage() {
  const params = useParams<{ seriesId: string }>();
  const { enabled, loading } = usePodcastsEnabled();
  const { play, nowPlaying, isPlaying, togglePlayPause } = useSongPlayer();
  const [series, setSeries] = useState<PodcastSeries | null>(null);
  const [episodes, setEpisodes] = useState<PodcastEpisode[]>([]);

  useEffect(() => {
    if (!enabled || !params.seriesId) return;
    fetch(`/api/podcasts/series/${params.seriesId}`)
      .then(res => res.json())
      .then(body => {
        setSeries(body?.series ?? null);
        setEpisodes(Array.isArray(body?.episodes) ? body.episodes : []);
      })
      .catch(() => undefined);
  }, [enabled, params.seriesId]);

  if (loading || !enabled) return <main className="pod-page" />;
  if (!series) return <main className="pod-page"><p className="pod-empty">Series not found.</p></main>;

  return (
    <main className="pod-page">
      <div className="pod-series-card" style={{ marginBottom: 20 }}>
        {series.coverUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={series.coverUrl} alt="" style={{ width: 96, height: 96 }} />
        ) : (
          <span className="pod-row-cover" style={{ width: 96, height: 96 }} />
        )}
        <div>
          <h1>{series.title}</h1>
          <p className="pod-sub">{series.creatorName || hostsSubtitle(series.defaultHostNames)}</p>
          <p>{series.description}</p>
        </div>
      </div>
      <div className="pod-series-grid">
        {episodes.map(episode => {
          const active = nowPlaying?.episodeId === episode.id;
          const playing = Boolean(active && isPlaying);
          return (
            <div key={episode.id} className="pod-row">
              {episode.coverUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img className="pod-row-cover" src={episode.coverUrl} alt="" />
              ) : (
                <span className="pod-row-cover" />
              )}
              <div style={{ flex: 1, minWidth: 0 }}>
                <a href={`/podcasts/episodes/${episode.id}`} className="pod-title" style={{ marginTop: 0 }}>
                  {episode.title}
                </a>
                <p className="pod-sub">
                  {hostsSubtitle(episode.hostNames, episode.seriesTitle)}
                  {episode.publishedAt ? ` · ${new Date(episode.publishedAt).toLocaleDateString()}` : ''}
                </p>
              </div>
              <span className="pod-sub" style={{ fontVariantNumeric: 'tabular-nums' }}>
                {formatDurationBadge(episode.durationSec)}
              </span>
              <button
                type="button"
                className="pod-row-play"
                aria-label={playing ? `Pause ${episode.title}` : `Play ${episode.title}`}
                onClick={() => {
                  if (active) togglePlayPause();
                  else playPodcastEpisode(play, episode, 'series');
                }}
              >
                {playing ? <Pause size={18} /> : <Play size={18} />}
              </button>
            </div>
          );
        })}
      </div>
    </main>
  );
}

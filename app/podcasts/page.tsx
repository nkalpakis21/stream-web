'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePodcastsEnabled } from '@/hooks/usePodcastsEnabled';
import type { PodcastEpisode, PodcastSeries } from '@/lib/podcasts/model';
import { PodcastEpisodeCard } from '@/components/podcasts/PodcastEpisodeCard';
import '@/components/podcasts/podcasts.css';

export default function PodcastsDirectoryPage() {
  const { enabled, loading } = usePodcastsEnabled();
  const [series, setSeries] = useState<PodcastSeries[]>([]);
  const [episodes, setEpisodes] = useState<PodcastEpisode[]>([]);

  useEffect(() => {
    if (!enabled) return;
    fetch('/api/podcasts')
      .then(res => res.json())
      .then(body => {
        setSeries(Array.isArray(body?.series) ? body.series : []);
        setEpisodes(Array.isArray(body?.episodes) ? body.episodes : []);
      })
      .catch(() => undefined);
  }, [enabled]);

  if (loading) return <main className="pod-page" />;
  if (!enabled) return <main className="pod-page" />;

  return (
    <main className="pod-page">
      <h1>Podcasts</h1>
      {series.length === 0 && episodes.length === 0 ? (
        <p className="pod-empty">No episodes yet</p>
      ) : null}
      {episodes.length > 0 ? (
        <section>
          <h2>Recent episodes</h2>
          <div className="pod-rail" style={{ margin: '12px 0 28px' }}>
            {episodes.map(episode => (
              <PodcastEpisodeCard key={episode.id} episode={episode} source="directory" />
            ))}
          </div>
        </section>
      ) : null}
      <section className="pod-series-grid">
        {series.map(item => (
          <Link key={item.id} href={`/podcasts/${item.id}`} className="pod-series-card">
            {item.coverUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={item.coverUrl} alt="" />
            ) : (
              <span className="pod-row-cover" />
            )}
            <span>
              <strong>{item.title}</strong>
              <p className="pod-sub">{item.creatorName || item.defaultHostNames.join(' & ')}</p>
            </span>
          </Link>
        ))}
      </section>
    </main>
  );
}

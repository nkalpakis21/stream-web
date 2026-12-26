'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePodcastsEnabled } from '@/hooks/usePodcastsEnabled';
import type { PodcastEpisode } from '@/lib/podcasts/model';
import { PODCASTS_SEE_ALL, PODCASTS_SHELF_TITLE } from '@/lib/podcasts/copy';
import { PodcastEpisodeCard } from './PodcastEpisodeCard';
import './podcasts.css';

export function PodcastsShelf() {
  const { enabled } = usePodcastsEnabled();
  const [episodes, setEpisodes] = useState<PodcastEpisode[]>([]);

  useEffect(() => {
    if (!enabled) {
      setEpisodes([]);
      return;
    }
    let cancelled = false;
    fetch('/api/podcasts')
      .then(res => res.json())
      .then(body => {
        if (!cancelled) setEpisodes(Array.isArray(body?.episodes) ? body.episodes : []);
      })
      .catch(() => {
        if (!cancelled) setEpisodes([]);
      });
    return () => {
      cancelled = true;
    };
  }, [enabled]);

  if (!enabled || episodes.length === 0) return null;

  return (
    <section className="pod-shelf">
      <div className="hh-head">
        <h2>{PODCASTS_SHELF_TITLE}</h2>
        <Link href="/podcasts" className="pod-see">
          {PODCASTS_SEE_ALL}
        </Link>
      </div>
      <div className="pod-rail">
        {episodes.map(episode => (
          <PodcastEpisodeCard key={episode.id} episode={episode} source="home" />
        ))}
      </div>
    </section>
  );
}

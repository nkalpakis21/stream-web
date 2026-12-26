'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { usePodcastsEnabled } from '@/hooks/usePodcastsEnabled';
import type { PodcastEpisode } from '@/lib/podcasts/model';
import { PodcastEpisodeStage } from '@/components/podcasts/PodcastEpisodeStage';

export default function PodcastEpisodePage() {
  const params = useParams<{ episodeId: string }>();
  const { enabled, loading } = usePodcastsEnabled();
  const [episode, setEpisode] = useState<PodcastEpisode | null>(null);

  useEffect(() => {
    if (!enabled || !params.episodeId) return;
    fetch(`/api/podcasts/episodes/${params.episodeId}`)
      .then(res => res.json())
      .then(body => setEpisode(body?.episode ?? null))
      .catch(() => undefined);
  }, [enabled, params.episodeId]);

  if (loading || !enabled) return <main className="pod-page" />;
  if (!episode) return <main className="pod-page"><p className="pod-empty">Episode not found.</p></main>;
  return <PodcastEpisodeStage episode={episode} />;
}

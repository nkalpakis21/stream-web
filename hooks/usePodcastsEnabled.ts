'use client';

import { useEffect, useState } from 'react';
import { podcastsFallbackOn } from '@/lib/podcasts/flags';

export function usePodcastsEnabled(): { enabled: boolean; loading: boolean } {
  const [enabled, setEnabled] = useState(() => podcastsFallbackOn());
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/podcasts/flag')
      .then(res => res.json())
      .then(body => {
        if (!cancelled) setEnabled(body?.podcastsEnabled === true);
      })
      .catch(() => {
        if (!cancelled) setEnabled(podcastsFallbackOn());
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return { enabled, loading };
}

'use client';

import { useEffect, useState } from 'react';
import { songHelperFallbackOn } from '@/lib/songHelper/flags';

export function useSongHelperEnabled(): { enabled: boolean; loading: boolean } {
  const [enabled, setEnabled] = useState(() => songHelperFallbackOn());
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/song-helper/flag')
      .then(res => res.json())
      .then(body => {
        if (!cancelled) setEnabled(body?.songHelperEnabled === true);
      })
      .catch(() => {
        if (!cancelled) setEnabled(songHelperFallbackOn());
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

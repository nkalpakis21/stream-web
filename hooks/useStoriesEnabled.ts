'use client';

import { useEffect, useState } from 'react';
import { storiesFallbackOn } from '@/lib/stories/flags';

export function useStoriesEnabled(): { enabled: boolean; loading: boolean } {
  const [enabled, setEnabled] = useState(() => storiesFallbackOn());
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/stories/flag')
      .then(res => res.json())
      .then(body => {
        if (!cancelled) setEnabled(body?.storiesEnabled === true);
      })
      .catch(() => {
        if (!cancelled) setEnabled(storiesFallbackOn());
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

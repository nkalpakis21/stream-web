'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { CreatePlusTile } from '@/components/create/CreatePlusTile';
import { usePodcastsEnabled } from '@/hooks/usePodcastsEnabled';
import { ANALYTICS_EVENTS, trackEvent } from '@/lib/analytics/track';
import { CREATE_ARTIST_HREF, CREATE_PODCAST_HREF, STUDIO_NEW_SONG_HREF } from '@/lib/create/paths';
import {
  CREATE_ARTIST_TILE_BODY,
  CREATE_ARTIST_TILE_LABEL,
  CREATE_ARTIST_TILE_TITLE,
  CREATE_PODCAST_TILE_BODY,
  CREATE_PODCAST_TILE_LABEL,
  CREATE_PODCAST_TILE_TITLE,
  CREATE_SONG_TILE_BODY,
  CREATE_SONG_TILE_LABEL,
  CREATE_SONG_TILE_TITLE,
} from '@/lib/create/tiles';

interface CreateEntrySheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function CreateEntrySheet({ open, onOpenChange }: CreateEntrySheetProps) {
  const router = useRouter();
  const { enabled: podcastsEnabled } = usePodcastsEnabled();

  useEffect(() => {
    if (!open) return;

    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onOpenChange(false);
    };
    document.addEventListener('keydown', onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [open, onOpenChange]);

  if (!open) return null;

  const go = (href: string, eventName?: string) => {
    if (eventName) trackEvent(eventName);
    onOpenChange(false);
    router.push(href);
  };

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center px-4 py-8">
      <button
        type="button"
        aria-label="Close create"
        className="absolute inset-0 bg-black/60"
        onClick={() => onOpenChange(false)}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-entry-title"
        className="relative w-full max-w-lg rounded-[12px] border border-white/10 bg-card p-6 shadow-xl sm:p-8"
      >
        <h2
          id="create-entry-title"
          className="font-playfair text-[24px] font-semibold tracking-tight text-foreground sm:text-[29px]"
        >
          Create
        </h2>
        <p className="mt-2 text-sm text-muted-foreground">Pick a song, artist, or podcast.</p>

        <div className="create-plus-grid mt-6">
          <CreatePlusTile
            headline={CREATE_SONG_TILE_TITLE}
            subheadline={CREATE_SONG_TILE_BODY}
            accessibilityLabel={CREATE_SONG_TILE_LABEL}
            tone="song"
            onClick={() => go(STUDIO_NEW_SONG_HREF, ANALYTICS_EVENTS.CREATE_SHEET_SONG)}
          />
          <CreatePlusTile
            headline={CREATE_ARTIST_TILE_TITLE}
            subheadline={CREATE_ARTIST_TILE_BODY}
            accessibilityLabel={CREATE_ARTIST_TILE_LABEL}
            tone="artist"
            onClick={() => go(CREATE_ARTIST_HREF, ANALYTICS_EVENTS.CREATE_SHEET_ARTIST)}
          />
          {podcastsEnabled ? (
            <CreatePlusTile
              headline={CREATE_PODCAST_TILE_TITLE}
              subheadline={CREATE_PODCAST_TILE_BODY}
              accessibilityLabel={CREATE_PODCAST_TILE_LABEL}
              tone="podcast"
              onClick={() => go(CREATE_PODCAST_HREF)}
            />
          ) : null}
        </div>

        <button
          type="button"
          onClick={() => onOpenChange(false)}
          className="listen-btn-ghost mt-6"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

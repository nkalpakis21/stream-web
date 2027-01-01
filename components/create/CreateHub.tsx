'use client';

import { CreatePlusTile } from '@/components/create/CreatePlusTile';
import { usePodcastsEnabled } from '@/hooks/usePodcastsEnabled';
import {
  CREATE_ARTIST_HREF,
  CREATE_PODCAST_HREF,
  STUDIO_NEW_SONG_HREF,
} from '@/lib/create/paths';
import {
  CREATE_ARTIST_TILE_BODY,
  CREATE_ARTIST_TILE_LABEL,
  CREATE_ARTIST_TILE_TITLE,
  CREATE_HUB_LEDE,
  CREATE_HUB_TITLE,
  CREATE_PODCAST_TILE_BODY,
  CREATE_PODCAST_TILE_LABEL,
  CREATE_PODCAST_TILE_TITLE,
  CREATE_SONG_TILE_BODY,
  CREATE_SONG_TILE_LABEL,
  CREATE_SONG_TILE_TITLE,
} from '@/lib/create/tiles';

export function CreateHub() {
  const { enabled: podcastsEnabled } = usePodcastsEnabled();

  return (
    <div className="min-h-screen bg-[#0A0A10]">
      <main className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <p className="text-xs font-medium uppercase tracking-[0.08em] text-[#978FD0]">Studio</p>
        <h1 className="listen-h1 mt-1 text-[#F5F4F8]">{CREATE_HUB_TITLE}</h1>
        <p className="mt-2 max-w-xl text-sm leading-5 text-[#8B8896]">{CREATE_HUB_LEDE}</p>
        <div className="create-plus-grid mt-8">
          <CreatePlusTile
            headline={CREATE_SONG_TILE_TITLE}
            subheadline={CREATE_SONG_TILE_BODY}
            accessibilityLabel={CREATE_SONG_TILE_LABEL}
            tone="song"
            href={STUDIO_NEW_SONG_HREF}
          />
          <CreatePlusTile
            headline={CREATE_ARTIST_TILE_TITLE}
            subheadline={CREATE_ARTIST_TILE_BODY}
            accessibilityLabel={CREATE_ARTIST_TILE_LABEL}
            tone="artist"
            href={CREATE_ARTIST_HREF}
          />
          {podcastsEnabled ? (
            <CreatePlusTile
              headline={CREATE_PODCAST_TILE_TITLE}
              subheadline={CREATE_PODCAST_TILE_BODY}
              accessibilityLabel={CREATE_PODCAST_TILE_LABEL}
              tone="podcast"
              href={CREATE_PODCAST_HREF}
            />
          ) : null}
        </div>
      </main>
    </div>
  );
}

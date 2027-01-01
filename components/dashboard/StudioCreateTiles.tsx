'use client';

import { CreatePlusTile } from '@/components/create/CreatePlusTile';
import { usePodcastsEnabled } from '@/hooks/usePodcastsEnabled';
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

export function StudioCreateTiles() {
  const { enabled: podcastsEnabled } = usePodcastsEnabled();

  return (
    <div className="create-plus-grid is-studio">
      <CreatePlusTile
        density="studio"
        headline={CREATE_SONG_TILE_TITLE}
        subheadline={CREATE_SONG_TILE_BODY}
        accessibilityLabel={CREATE_SONG_TILE_LABEL}
        tone="song"
        href={STUDIO_NEW_SONG_HREF}
      />
      <CreatePlusTile
        density="studio"
        headline={CREATE_ARTIST_TILE_TITLE}
        subheadline={CREATE_ARTIST_TILE_BODY}
        accessibilityLabel={CREATE_ARTIST_TILE_LABEL}
        tone="artist"
        href={CREATE_ARTIST_HREF}
      />
      {podcastsEnabled ? (
        <CreatePlusTile
          density="studio"
          headline={CREATE_PODCAST_TILE_TITLE}
          subheadline={CREATE_PODCAST_TILE_BODY}
          accessibilityLabel={CREATE_PODCAST_TILE_LABEL}
          tone="podcast"
          span="full"
          href={CREATE_PODCAST_HREF}
        />
      ) : null}
    </div>
  );
}

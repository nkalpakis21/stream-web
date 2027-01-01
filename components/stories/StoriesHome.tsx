'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '@/components/providers/AuthProvider';
import { useBlocksOptional } from '@/components/providers/BlocksProvider';
import { useStoriesEnabled } from '@/hooks/useStoriesEnabled';
import {
  STORY_A11Y_ADD,
  STORY_CREATE_ARTIST,
  STORY_CREATE_ARTIST_BODY,
  STORY_LIMIT,
  STORY_POST_AS,
  STORY_POST_FAILED,
  STORY_TRY_AGAIN,
  STORY_YOUR,
  storyA11yLabel,
  storyCountLabel,
} from '@/lib/stories/copy';
import { fetchStoriesFeed, markStorySeenRequest, postStoryRequest, deleteStoryRequest, reportStoryRequest, type StoriesFeed } from '@/lib/stories/client';
import { ownStoryBubble, rowHasPublicStories } from '@/lib/stories/row';
import { getInitials } from '@/lib/utils/avatar';
import { StoryEditor } from '@/components/stories/StoryEditor';
import { StoryViewer } from '@/components/stories/StoryViewer';
import './stories.css';

const LOCAL_SEEN = 'ss_story_seen';

function readLocalSeen(): string[] {
  try {
    const raw = localStorage.getItem(LOCAL_SEEN);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter(item => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

function writeLocalSeen(ids: string[]) {
  localStorage.setItem(LOCAL_SEEN, JSON.stringify([...new Set(ids)].slice(-500)));
}

function StoryFace({ photoUrl, name }: { photoUrl: string | null; name: string }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [photoUrl]);
  if (!photoUrl || failed) {
    return <span className="st-face st-face-initials">{getInitials(name)}</span>;
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img className="st-face" src={photoUrl} alt="" onError={() => setFailed(true)} />
  );
}

export function StoriesHome() {
  const { enabled } = useStoriesEnabled();
  const { user } = useAuth();
  const blocks = useBlocksOptional();
  const fileRef = useRef<HTMLInputElement>(null);
  const go = (path: string) => {
    if (typeof window !== 'undefined') window.location.assign(path);
  };
  const [feed, setFeed] = useState<StoriesFeed | null>(null);
  const [picker, setPicker] = useState(false);
  const [needArtist, setNeedArtist] = useState(false);
  const [limitNote, setLimitNote] = useState(false);
  const [artistId, setArtistId] = useState<string | null>(null);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [failed, setFailed] = useState<{ file: Blob; text: string; artistId: string } | null>(null);
  const [viewer, setViewer] = useState<string | 'own' | null>(null);

  const reload = useCallback(async () => {
    if (!enabled) return;
    const next = await fetchStoriesFeed(user);
    if (!user) {
      const local = new Set(readLocalSeen());
      next.row = next.row.map(item => {
        if (item.kind !== 'artist') return item;
        const stories = item.artist.stories.map(story => ({ ...story, seen: local.has(story.id) }));
        return { ...item, artist: { ...item.artist, stories, unseen: stories.some(story => !story.seen) } };
      });
    }
    setFeed(next);
  }, [enabled, user]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const ownBubble = ownStoryBubble(
    feed?.row ?? [],
    feed?.ownArtists[0] ? { name: feed.ownArtists[0].name, photoUrl: feed.ownArtists[0].photoUrl } : null
  );
  const chosen = feed?.ownArtists.find(artist => artist.id === artistId) ?? null;

  const startPost = () => {
    if (!user) {
      go('/signin');
      return;
    }
    const artists = feed?.ownArtists ?? [];
    if (artists.length === 0) {
      setNeedArtist(true);
      return;
    }
    if (artists.length === 1) {
      if (artists[0].liveCount >= 10) {
        setLimitNote(true);
        return;
      }
      setArtistId(artists[0].id);
      fileRef.current?.click();
      return;
    }
    setPicker(true);
  };

  const pickArtist = (id: string, liveCount: number) => {
    if (liveCount >= 10) return;
    setArtistId(id);
    setPicker(false);
    fileRef.current?.click();
  };

  const upload = async (file: Blob, text: string, forArtist: string) => {
    if (!user) return;
    setUploading(true);
    setFailed(null);
    setPhotoUrl(null);
    try {
      await postStoryRequest(user, { artistId: forArtist, file, text });
      await reload();
    } catch {
      setFailed({ file, text, artistId: forArtist });
    } finally {
      setUploading(false);
    }
  };

  const onSeen = useCallback((storyId: string) => {
    if (user) void markStorySeenRequest(user, storyId);
    else writeLocalSeen([...readLocalSeen(), storyId]);
  }, [user]);

  const showRow = Boolean(enabled && feed && (user || rowHasPublicStories(feed.row)));
  const artistsForPicker = feed?.ownArtists ?? [];

  const rowItems = useMemo(() => feed?.row ?? [], [feed]);

  if (!showRow) return null;

  return (
    <>
      <div className="st-row" aria-label="Stories">
        {user ? (
          <div className="st-item">
            <button
              type="button"
              className="st-item"
              aria-label={STORY_YOUR}
              onClick={() => {
                const own = rowItems.find(item => item.kind === 'own');
                if (own && own.kind === 'own' && own.artists.length > 0) setViewer('own');
                else startPost();
              }}
            >
              <span className={`st-ring own${uploading ? ' upload' : ''}`}>
                <span className="st-gap">
                  <StoryFace photoUrl={ownBubble.photoUrl} name={ownBubble.name || STORY_YOUR} />
                </span>
                <span
                  className="st-plus"
                  role="button"
                  aria-label={STORY_A11Y_ADD}
                  onClick={event => {
                    event.stopPropagation();
                    startPost();
                  }}
                >+</span>
              </span>
              <div className="st-label mute">{STORY_YOUR}</div>
            </button>
          </div>
        ) : null}
        {rowItems.filter(item => item.kind === 'artist').map(item => {
          if (item.kind !== 'artist') return null;
          const seen = !item.artist.unseen;
          return (
            <button
              key={item.artist.artistId}
              type="button"
              className="st-item"
              aria-label={storyA11yLabel(item.artist.name, seen)}
              onClick={() => setViewer(item.artist.artistId)}
            >
              <span className={`st-ring ${seen ? 'seen' : 'unseen'}`}>
                <span className="st-gap">
                  <StoryFace photoUrl={item.artist.photoUrl} name={item.artist.name} />
                </span>
              </span>
              <div className="st-label">{item.artist.name}</div>
            </button>
          );
        })}
      </div>

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        hidden
        onChange={event => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (!file) return;
          setPhotoUrl(URL.createObjectURL(file));
        }}
      />

      {picker ? (
        <div className="st-scrim st-post-scrim" onClick={() => setPicker(false)}>
          <div className="st-dialog st-post-sheet" onClick={event => event.stopPropagation()} role="dialog" aria-label={STORY_POST_AS}>
            <div className="st-grabber" aria-hidden="true" />
            <button type="button" className="st-close" aria-label="Close" onClick={() => setPicker(false)}>×</button>
            <h2>{STORY_POST_AS}</h2>
            {artistsForPicker.map(artist => {
              const capped = artist.liveCount >= 10;
              return (
                <button key={artist.id} type="button" className="st-pick" disabled={capped} onClick={() => pickArtist(artist.id, artist.liveCount)}>
                  {artist.photoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img className="st-face" src={artist.photoUrl} alt="" />
                  ) : <span className="st-face" />}
                  <span>
                    <strong>{artist.name}</strong>
                    <span>{capped ? STORY_LIMIT : storyCountLabel(artist.liveCount)}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      {needArtist ? (
        <div className="st-scrim" onClick={() => setNeedArtist(false)}>
          <div className="st-dialog">
            <p>{STORY_CREATE_ARTIST_BODY}</p>
            <button type="button" className="st-pick" onClick={() => go('/create?step=artist')}>{STORY_CREATE_ARTIST}</button>
          </div>
        </div>
      ) : null}

      {limitNote ? (
        <div className="st-scrim" onClick={() => setLimitNote(false)}>
          <div className="st-dialog"><p>{STORY_LIMIT}</p></div>
        </div>
      ) : null}

      {photoUrl && chosen ? (
        <StoryEditor
          photoUrl={photoUrl}
          artistName={chosen.name}
          artistPhotoUrl={chosen.photoUrl}
          onClose={() => setPhotoUrl(null)}
          onShare={(file, text) => void upload(file, text, chosen.id)}
        />
      ) : null}

      {viewer && feed ? (
        <StoryViewer
          row={feed.row}
          startId={viewer}
          viewerId={user?.uid ?? null}
          onClose={() => { setViewer(null); void reload(); }}
          onSeen={onSeen}
          onDelete={async storyId => {
            if (!user) return;
            await deleteStoryRequest(user, storyId);
          }}
          onReport={async (storyId, reason) => {
            if (!user) {
              go('/signin');
              return;
            }
            await reportStoryRequest(user, storyId, reason);
          }}
          onBlock={async ownerId => {
            if (!user) {
              go('/signin');
              return;
            }
            await blocks?.blockUser(ownerId);
          }}
        />
      ) : null}

      {failed ? (
        <div className="st-fail">
          <span>{STORY_POST_FAILED}</span>
          <button type="button" onClick={() => void upload(failed.file, failed.text, failed.artistId)}>{STORY_TRY_AGAIN}</button>
        </div>
      ) : null}
    </>
  );
}

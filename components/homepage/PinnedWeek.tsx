'use client';

import { useEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { useSongPlayer } from '@/components/songs/SongPlayerProvider';
import '@/components/liveChat/live-chat.css';

export type PinnedSong = {
  songId: string;
  title: string;
  artistName: string;
  artistId: string;
  coverUrl: string | null;
  audioUrl: string | null;
};

export function PinnedWeek() {
  const [songs, setSongs] = useState<PinnedSong[]>([]);
  const scroller = useRef<HTMLDivElement>(null);
  const { play, nowPlaying, isPlaying, togglePlayPause } = useSongPlayer();

  useEffect(() => {
    let stop = () => {};
    let cancelled = false;
    void import('firebase/firestore').then(async firestore => {
      const { db } = await import('@/lib/firebase/config');
      if (cancelled) return;
      stop = firestore.onSnapshot(
        firestore.doc(db, 'home', 'pinned'),
        snap => {
          const value = snap.exists() ? snap.get('songs') : [];
          setSongs(Array.isArray(value) ? value.filter(isPinned) : []);
        },
        () => setSongs([])
      );
    });
    return () => {
      cancelled = true;
      stop();
    };
  }, []);

  if (songs.length === 0) return null;

  const onPlay = (song: PinnedSong) => {
    if (!song.audioUrl) {
      if (typeof window !== 'undefined') window.location.assign(`/songs/${song.songId}`);
      return;
    }
    if (nowPlaying?.songId === song.songId) {
      togglePlayPause();
      return;
    }
    play({
      songId: song.songId,
      songTitle: song.title,
      artistName: song.artistName,
      artistId: song.artistId,
      audioUrl: song.audioUrl,
      albumCoverUrl: song.coverUrl,
      coverPosterUrl: song.coverUrl,
    });
  };

  return (
    <div className="pin-wrap relative mb-6">
      <div
        ref={scroller}
        className="pin-row"
        tabIndex={0}
        aria-label="Top this week"
        onKeyDown={event => {
          if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
          event.preventDefault();
          scroller.current?.scrollBy({ left: event.key === 'ArrowRight' ? 416 : -416, behavior: 'smooth' });
        }}
      >
        {songs.map((song, index) => {
          const playing = Boolean(isPlaying && nowPlaying?.songId === song.songId);
          return (
            <article key={song.songId} className="pin-card">
              <span
                className="pin-cover"
                style={song.coverUrl ? { backgroundImage: `url("${song.coverUrl}")` } : undefined}
              />
              <div className="pin-copy">
                <div className="pin-kicker">Top this week</div>
                <div className="pin-title" data-entity="track">{song.title}</div>
                <div className="pin-meta">
                  <div className="pin-artist" data-entity="artist">{song.artistName}</div>
                  <button type="button" className="pin-play" onClick={() => onPlay(song)} aria-label={playing ? `Pause ${song.title}` : `Play ${song.title}`}>
                    {playing ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" className="pin-play-icon" />}
                  </button>
                </div>
              </div>
              {songs.length > 1 ? <div className="pin-count">{index + 1} / {songs.length}</div> : null}
            </article>
          );
        })}
      </div>
      {songs.length > 1 ? (
        <button
          type="button"
          className="pin-next"
          aria-label="Next pinned song"
          onClick={() => scroller.current?.scrollBy({ left: 416, behavior: 'smooth' })}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
            <path d="M9 5l7 7-7 7" />
          </svg>
        </button>
      ) : null}
    </div>
  );
}

function isPinned(value: unknown): value is PinnedSong {
  if (!value || typeof value !== 'object') return false;
  const song = value as PinnedSong;
  return typeof song.songId === 'string' && typeof song.title === 'string';
}

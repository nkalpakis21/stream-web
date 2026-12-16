'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { SpotifyPlayer } from './SpotifyPlayer';
import { ListenPlayer } from '@/components/player/ListenPlayer';
import { isStudioPath } from '@/lib/listen/surface';
import { getSongVersions } from '@/lib/services/songs';
import { audioUrlForPlayback } from '@/lib/songs/audioAvailability';
import { advanceToPlayable } from '@/lib/player/skipQueue';
import { bindPlayerPause, startPlayerAudio } from '@/lib/player/boundAudio';
import { isSongPagePath } from '@/lib/songs/paths';
import {
  armAfterToggle,
  blockedAfter,
  createAudiblePlayCounter,
  shouldArmPlay,
  trackPlay,
} from '@/lib/utils/playTracking';
import type { CoverFields } from '@/lib/covers/resolve';

export interface PlayerTrack extends CoverFields {
  songId?: string;
  songTitle: string;
  artistName: string;
  artistId?: string;
  albumCoverUrl: string | null;
  audioUrl?: string;
}

export interface NowPlaying extends PlayerTrack {
  audioUrl: string;
}

interface SongPlayerContextType {
  nowPlaying: NowPlaying | null;
  isPlaying: boolean;
  canPrev: boolean;
  canNext: boolean;
  play: (song: NowPlaying, queue?: PlayerTrack[]) => void;
  pause: () => void;
  togglePlayPause: () => void;
  close: () => void;
  playPrev: () => void;
  playNext: () => void;
  skipEnded: () => void;
}

const SongPlayerContext = createContext<SongPlayerContextType | undefined>(undefined);

function sameTrack(a: PlayerTrack, b: PlayerTrack) {
  if (a.songId && b.songId) return a.songId === b.songId;
  return Boolean(a.audioUrl && b.audioUrl && a.audioUrl === b.audioUrl);
}

async function resolveAudio(item: PlayerTrack): Promise<string | null> {
  if (item.songId) {
    try {
      const versions = await getSongVersions(item.songId);
      if (versions.length > 0) return audioUrlForPlayback(versions, item.audioUrl);
    } catch {
      // A direct URL is only used when versions cannot be read.
    }
  }
  return audioUrlForPlayback(null, item.audioUrl);
}

export function SongPlayerProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const studio = isStudioPath(pathname);
  const [nowPlaying, setNowPlaying] = useState<NowPlaying | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [queue, setQueue] = useState<PlayerTrack[]>([]);
  const [index, setIndex] = useState(0);
  const queueRef = useRef<PlayerTrack[]>([]);
  const indexRef = useRef(0);
  const playRequest = useRef(0);
  const pathnameRef = useRef(pathname);
  const nowPlayingRef = useRef<NowPlaying | null>(null);
  const isPlayingRef = useRef(false);
  const endedRef = useRef(false);
  const blockedRef = useRef(false);
  const playCounter = useRef(createAudiblePlayCounter());
  pathnameRef.current = pathname;
  nowPlayingRef.current = nowPlaying;
  isPlayingRef.current = isPlaying;

  const armPlay = useCallback((songId: string | undefined, audioUrl: string, force = false) => {
    const current = nowPlayingRef.current;
    if (
      !shouldArmPlay({
        songId,
        audioUrl,
        force,
        isPlaying: isPlayingRef.current,
        currentSongId: current?.songId,
        currentAudioUrl: current?.audioUrl,
      })
    ) {
      return;
    }
    playCounter.current.arm(songId, audioUrl, force);
  }, []);

  const onAudioPlaying = useCallback((elementSrc: string) => {
    const heard = playCounter.current.playing(elementSrc);
    if (!heard) return;
    blockedRef.current = blockedAfter('credit');
    void trackPlay(heard.songId, { skipFunnel: isSongPagePath(pathnameRef.current || '') });
  }, []);

  const onAutoplayBlocked = useCallback(() => {
    playCounter.current.block();
    blockedRef.current = blockedAfter('blocked');
    isPlayingRef.current = false;
    setIsPlaying(false);
  }, []);

  const land = useCallback(async (start: number, direction: 1 | -1, ifNone: 'pause' | 'clear') => {
    blockedRef.current = blockedAfter('start');
    const list = queueRef.current;
    const request = ++playRequest.current;
    const landed = await advanceToPlayable(list, start, direction, resolveAudio);
    if (playRequest.current !== request) return;
    if (!landed) {
      setIsPlaying(false);
      if (ifNone === 'clear') setNowPlaying(null);
      return;
    }
    indexRef.current = landed.index;
    setIndex(landed.index);
    const track = list[landed.index];
    setNowPlaying({ ...track, audioUrl: landed.audioUrl });
    setIsPlaying(true);
    armPlay(track?.songId, landed.audioUrl);
  }, [armPlay]);

  const play = useCallback((song: NowPlaying, nextQueue?: PlayerTrack[]) => {
    blockedRef.current = blockedAfter('start');
    const list = nextQueue && nextQueue.length > 0 ? nextQueue : [song];
    const found = list.findIndex(item => sameTrack(item, song));
    const start = found >= 0 ? found : 0;
    const seeded = list.map((item, itemIndex) =>
      itemIndex === start ? { ...item, audioUrl: song.audioUrl || item.audioUrl } : item
    );
    queueRef.current = seeded;
    indexRef.current = start;
    setQueue(seeded);
    setIndex(start);
    const url = seeded[start]?.audioUrl;
    if (url && !studio) {
      setNowPlaying({ ...seeded[start], audioUrl: url });
      setIsPlaying(true);
      void startPlayerAudio(url).catch(() => {
        onAutoplayBlocked();
      });
      armPlay(seeded[start]?.songId, url);
      return;
    }
    void land(start, 1, 'clear');
  }, [land, studio, armPlay, onAutoplayBlocked]);

  const pause = useCallback(() => {
    setIsPlaying(false);
  }, []);

  useEffect(() => {
    bindPlayerPause(pause);
    return () => bindPlayerPause(null);
  }, [pause]);

  const togglePlayPause = useCallback(() => {
    const next = !isPlayingRef.current;
    const current = nowPlayingRef.current;
    const decision = armAfterToggle({
      nextPlaying: next,
      ended: endedRef.current,
      blocked: blockedRef.current,
      songId: current?.songId,
      audioUrl: current?.audioUrl,
    });
    endedRef.current = decision.ended;
    blockedRef.current = decision.blocked;
    if (decision.arm) armPlay(decision.arm.songId, decision.arm.audioUrl, decision.arm.force);
    isPlayingRef.current = next;
    setIsPlaying(next);
  }, [armPlay]);

  const close = useCallback(() => {
    playRequest.current += 1;
    queueRef.current = [];
    indexRef.current = 0;
    endedRef.current = false;
    blockedRef.current = false;
    playCounter.current.reset();
    setNowPlaying(null);
    setIsPlaying(false);
    setQueue([]);
    setIndex(0);
  }, []);

  const playPrev = useCallback(() => {
    void land(indexRef.current - 1, -1, 'pause');
  }, [land]);

  const playNext = useCallback(() => {
    void land(indexRef.current + 1, 1, 'pause');
  }, [land]);

  const skipEnded = useCallback(() => {
    if (indexRef.current + 1 < queueRef.current.length) {
      endedRef.current = false;
      void land(indexRef.current + 1, 1, 'pause');
      return;
    }
    endedRef.current = true;
    setIsPlaying(false);
  }, [land]);

  const skipFailed = useCallback(() => {
    playCounter.current.fail();
    void land(indexRef.current + 1, 1, 'clear');
  }, [land]);

  const value = useMemo<SongPlayerContextType>(
    () => ({
      nowPlaying,
      isPlaying,
      canPrev: index > 0,
      canNext: index + 1 < queue.length,
      play,
      pause,
      togglePlayPause,
      close,
      playPrev,
      playNext,
      skipEnded,
    }),
    [nowPlaying, isPlaying, index, queue.length, play, pause, togglePlayPause, close, playPrev, playNext, skipEnded]
  );

  return (
    <SongPlayerContext.Provider value={value}>
      {children}
      {studio ? (
        nowPlaying ? (
          <SpotifyPlayer
            songTitle={nowPlaying.songTitle}
            artistName={nowPlaying.artistName}
            albumCoverUrl={nowPlaying.albumCoverUrl}
            audioUrl={nowPlaying.audioUrl}
            isPlaying={isPlaying}
            onPlayPause={togglePlayPause}
            onClose={close}
            onPlaybackError={skipFailed}
            onPlaying={onAudioPlaying}
            onAutoplayBlocked={onAutoplayBlocked}
          />
        ) : null
      ) : (
        <ListenPlayer
          nowPlaying={nowPlaying}
          isPlaying={isPlaying}
          canPrev={index > 0}
          canNext={index + 1 < queue.length}
          onToggle={togglePlayPause}
          onPrev={playPrev}
          onNext={playNext}
          onEnded={skipEnded}
          onPlaybackError={skipFailed}
          onPlaying={onAudioPlaying}
          onAutoplayBlocked={onAutoplayBlocked}
          showCoin={!isSongPagePath(pathname) && pathname !== '/'}
        />
      )}
    </SongPlayerContext.Provider>
  );
}

/** Test and static render. No router, no player chrome. */
export function SongPlayerStaticProvider({ children }: { children: ReactNode }) {
  const value = useMemo<SongPlayerContextType>(
    () => ({
      nowPlaying: null,
      isPlaying: false,
      canPrev: false,
      canNext: false,
      play: () => {},
      pause: () => {},
      togglePlayPause: () => {},
      close: () => {},
      playPrev: () => {},
      playNext: () => {},
      skipEnded: () => {},
    }),
    []
  );
  return <SongPlayerContext.Provider value={value}>{children}</SongPlayerContext.Provider>;
}

export function useSongPlayer() {
  const context = useContext(SongPlayerContext);
  if (context === undefined) {
    throw new Error('useSongPlayer must be used within a SongPlayerProvider');
  }
  return context;
}

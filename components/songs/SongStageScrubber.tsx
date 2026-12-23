'use client';

import { useEffect, useRef, useState } from 'react';
import { useSongPlayer } from '@/components/songs/SongPlayerProvider';
import { playerAudioElement } from '@/lib/player/boundAudio';

function formatClock(total: number): string {
  if (!Number.isFinite(total) || total < 0) return '0:00';
  const sec = Math.floor(total);
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function secondsAt(el: HTMLElement, clientX: number, duration: number): number {
  if (duration <= 0) return 0;
  const rect = el.getBoundingClientRect();
  const ratio = rect.width > 0 ? (clientX - rect.left) / rect.width : 0;
  return Math.min(duration, Math.max(0, ratio * duration));
}

/** Progress under the song-page cover. Drag updates the fill; release seeks the song. */
export function SongStageScrubber({
  songId,
  durationSeconds,
}: {
  songId: string;
  durationSeconds?: number | null;
}) {
  const { nowPlaying } = useSongPlayer();
  const playingThis = nowPlaying?.songId === songId;
  const scrubbing = useRef(false);
  const gesture = useRef<'idle' | 'pending' | 'scrub' | 'scroll'>('idle');
  const start = useRef({ x: 0, y: 0 });
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(
    durationSeconds != null && durationSeconds > 0 ? durationSeconds : 0
  );

  useEffect(() => {
    if (!playingThis) {
      setCurrentTime(0);
      return;
    }
    const onTime = (event: Event) => {
      if (scrubbing.current) return;
      const detail = (event as CustomEvent<{ currentTime: number }>).detail;
      if (detail && Number.isFinite(detail.currentTime)) setCurrentTime(detail.currentTime);
      const audioDuration = playerAudioElement()?.duration;
      if (audioDuration != null && Number.isFinite(audioDuration) && audioDuration > 0) {
        setDuration(audioDuration);
      }
    };
    window.addEventListener('audio-timeupdate', onTime);
    return () => window.removeEventListener('audio-timeupdate', onTime);
  }, [playingThis]);

  useEffect(() => {
    if (durationSeconds != null && durationSeconds > 0) setDuration(durationSeconds);
  }, [durationSeconds]);

  const shownDuration = duration > 0 ? duration : 0;
  const progress = shownDuration > 0 ? (currentTime / shownDuration) * 100 : 0;
  const enabled = playingThis && shownDuration > 0;

  const preview = (el: HTMLElement, clientX: number) => {
    if (!enabled) return;
    setCurrentTime(secondsAt(el, clientX, shownDuration));
  };

  const finish = (el: HTMLElement, clientX: number) => {
    if (!scrubbing.current) return;
    scrubbing.current = false;
    if (!enabled) return;
    const next = secondsAt(el, clientX, shownDuration);
    setCurrentTime(next);
    window.dispatchEvent(new CustomEvent('lyrics-seek', { detail: { timestamp: next } }));
  };

  return (
    <div className="song-stage-scrub">
      <span className="song-stage-scrub-time">{formatClock(playingThis ? currentTime : 0)}</span>
      <button
        type="button"
        className="song-stage-scrub-hit"
        disabled={!enabled}
        aria-label="Song progress"
        onPointerDown={event => {
          if (!enabled) return;
          gesture.current = 'pending';
          start.current = { x: event.clientX, y: event.clientY };
        }}
        onPointerMove={event => {
          if (gesture.current === 'idle' || gesture.current === 'scroll') return;
          const dx = event.clientX - start.current.x;
          const dy = event.clientY - start.current.y;
          if (gesture.current === 'pending') {
            if (Math.abs(dy) > 8 && Math.abs(dy) > Math.abs(dx)) {
              gesture.current = 'scroll';
              return;
            }
            if (Math.abs(dx) < 6) return;
            gesture.current = 'scrub';
            scrubbing.current = true;
            event.currentTarget.setPointerCapture(event.pointerId);
          }
          preview(event.currentTarget, event.clientX);
        }}
        onPointerUp={event => {
          const tap = gesture.current === 'pending';
          const dragged = gesture.current === 'scrub';
          gesture.current = 'idle';
          if (!tap && !dragged) {
            scrubbing.current = false;
            return;
          }
          scrubbing.current = true;
          finish(event.currentTarget, event.clientX);
        }}
        onPointerCancel={() => {
          gesture.current = 'idle';
          scrubbing.current = false;
        }}
      >
        <span className="song-stage-scrub-track">
          <span className="song-stage-scrub-fill" style={{ width: `${progress}%` }} />
        </span>
      </button>
      <span className="song-stage-scrub-time">{formatClock(shownDuration)}</span>
    </div>
  );
}

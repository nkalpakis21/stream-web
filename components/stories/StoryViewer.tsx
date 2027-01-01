'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { reportStoryViewed } from '@/lib/analytics/reportFunnel';
import { REPORT_REASONS } from '@/lib/safety/reportPayload';
import {
  STORY_A11Y_CLOSE,
  STORY_A11Y_MORE,
  STORY_A11Y_NEXT,
  STORY_A11Y_PREV,
  STORY_CANCEL,
  STORY_DELETE,
  STORY_DELETE_TITLE,
  STORY_REPORT,
  STORY_UNAVAILABLE,
  blockArtistLabel,
} from '@/lib/stories/copy';
import { classifySwipe } from '@/lib/stories/gestures';
import { STORY_PHOTO_MS, storyAgeLabel } from '@/lib/stories/model';
import {
  flattenViewerArtists,
  nextArtist,
  nextPhoto,
  openViewerAt,
  previousArtist,
  previousPhoto,
  type ViewerCursor,
} from '@/lib/stories/viewer';
import type { StoryRowItem } from '@/lib/stories/model';
import { getInitials } from '@/lib/utils/avatar';

export function StoryViewer({
  row,
  startId,
  viewerId,
  onClose,
  onSeen,
  onDelete,
  onReport,
  onBlock,
}: {
  row: StoryRowItem[];
  startId: string | 'own';
  viewerId: string | null;
  onClose: () => void;
  onSeen: (storyId: string) => void;
  onDelete: (storyId: string) => Promise<void>;
  onReport: (storyId: string, reason: string) => Promise<void>;
  onBlock: (ownerId: string) => Promise<void>;
}) {
  const artists = useMemo(() => flattenViewerArtists(row), [row]);
  const go = (path: string) => {
    if (typeof window !== 'undefined') window.location.assign(path);
  };
  const [cursor, setCursor] = useState<ViewerCursor | null>(() => openViewerAt(artists, startId));
  const [paused, setPaused] = useState(false);
  const [fillStart, setFillStart] = useState(0);
  const [menu, setMenu] = useState<'menu' | 'delete' | 'report' | null>(null);
  const [turn, setTurn] = useState<'next' | 'prev' | null>(null);
  const hold = useRef<number | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);
  const fillFromRef = useRef(0);
  const fillElRef = useRef<HTMLElement | null>(null);
  const reduced = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const artist = cursor ? artists[cursor.artistIndex] : null;
  const photo = artist && cursor ? artist.stories[cursor.photoIndex] : null;
  const own = Boolean(photo && viewerId && photo.ownerId === viewerId);
  const mobile = typeof window !== 'undefined' && window.matchMedia('(max-width: 1023px)').matches;

  useEffect(() => {
    if (!photo) return;
    onSeen(photo.id);
    reportStoryViewed(photo.id, photo.artistId);
  }, [photo, onSeen]);

  const resetFill = () => {
    fillFromRef.current = 0;
    setFillStart(0);
  };

  const captureFill = () => {
    const el = fillElRef.current;
    if (!el) return;
    const transform = getComputedStyle(el).transform;
    if (!transform || transform === 'none') return;
    const scale = Number(transform.slice(transform.indexOf('(') + 1).split(',')[0]);
    if (Number.isFinite(scale)) fillFromRef.current = Math.min(1, Math.max(0, scale));
  };

  const advanceFill = () => {
    resetFill();
    const moved = cursor ? nextPhoto(artists, cursor) : 'close';
    if (moved === 'close') onClose();
    else setCursor(moved);
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
      if (!cursor) return;
      if (event.key === 'ArrowRight') {
        const moved = nextPhoto(artists, cursor);
        if (moved === 'close') onClose();
        else { resetFill(); setCursor(moved); }
      }
      if (event.key === 'ArrowLeft') {
        resetFill();
        setCursor(previousPhoto(artists, cursor));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [artists, cursor, onClose]);

  if (!artist || !photo || !cursor) {
    return (
      <div className="st-viewer">
        <p style={{ color: '#fff' }}>{STORY_UNAVAILABLE}</p>
        <button type="button" className="st-page-close" aria-label={STORY_A11Y_CLOSE} onClick={onClose}>×</button>
      </div>
    );
  }

  const goNext = () => {
    const moved = nextPhoto(artists, cursor);
    if (moved === 'close') onClose();
    else { resetFill(); setCursor(moved); }
  };
  const goPrev = () => {
    resetFill();
    setCursor(previousPhoto(artists, cursor));
  };
  const goArtist = (direction: 'next' | 'prev') => {
    setTurn(direction);
    window.setTimeout(() => {
      if (direction === 'next') {
        const moved = nextArtist(artists, cursor);
        if (moved === 'close') onClose();
        else { resetFill(); setCursor(moved); }
      } else {
        resetFill();
        setCursor(previousArtist(artists, cursor));
      }
      setTurn(null);
    }, reduced ? 120 : 220);
  };

  return (
    <div className="st-viewer" role="dialog" aria-label={`${artist.name} story`}>
      <button type="button" className="st-page-close" aria-label={STORY_A11Y_CLOSE} onClick={onClose}>×</button>
      <button type="button" className="st-arrow" style={{ left: 'calc(50% - 250px)' }} aria-label={STORY_A11Y_PREV} onClick={goPrev}>‹</button>
      <div
        className="st-frame"
        onPointerDown={event => {
          start.current = { x: event.clientX, y: event.clientY };
          swiped.current = false;
          hold.current = window.setTimeout(() => {
            captureFill();
            setPaused(true);
          }, 180);
        }}
        onPointerMove={event => {
          if (!start.current) return;
          if (Math.abs(event.clientX - start.current.x) > 12 || Math.abs(event.clientY - start.current.y) > 12) {
            swiped.current = true;
            if (hold.current) window.clearTimeout(hold.current);
            if (paused) setFillStart(fillFromRef.current);
            setPaused(false);
          }
        }}
        onPointerUp={event => {
          if (hold.current) window.clearTimeout(hold.current);
          const origin = start.current;
          start.current = null;
          if (paused && !swiped.current) {
            setFillStart(fillFromRef.current);
            setPaused(false);
            return;
          }
          if (mobile && origin) {
            const kind = classifySwipe(event.clientX - origin.x, event.clientY - origin.y);
            if (kind === 'close') {
              onClose();
              return;
            }
            if (kind === 'next-artist') {
              goArtist('next');
              return;
            }
            if (kind === 'prev-artist') {
              goArtist('prev');
              return;
            }
            if (kind !== 'tap') return;
          } else if (swiped.current) {
            return;
          }
          const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
          if (event.clientX - box.left < box.width / 3) goPrev();
          else goNext();
        }}
      >
        <div className={`st-stage${turn ? (reduced ? ' fade' : turn === 'next' ? ' cube-next' : ' cube-prev') : ''}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="st-photo" src={photo.imageUrl} alt="" style={{ objectFit: 'cover' }} />
        </div>
        <div className="st-topfade" />
        {!paused ? (
          <>
            <div className="st-bars">
              {artist.stories.map((item, index) => (
                <div key={item.id} className={`st-bar${index < cursor.photoIndex ? ' done' : ''}${index === cursor.photoIndex ? ' playing' : ''}`}>
                  <i
                    ref={index === cursor.photoIndex ? fillElRef : undefined}
                    onAnimationEnd={index === cursor.photoIndex ? advanceFill : undefined}
                    style={index === cursor.photoIndex ? {
                      animationDuration: `${Math.max(0, (1 - fillStart) * STORY_PHOTO_MS)}ms`,
                      ['--st-from' as string]: String(fillStart),
                      animationPlayState: paused || menu ? 'paused' : 'running',
                    } : undefined}
                  />
                </div>
              ))}
            </div>
            <div className="st-vhead">
              <button type="button" className="face" onClick={event => { event.stopPropagation(); go(`/artists/${artist.artistId}`); }}>
                {artist.photoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={artist.photoUrl} alt="" />
                ) : <span className="st-face st-face-initials" style={{ width: 32, height: 32 }}>{getInitials(artist.name)}</span>}
              </button>
              <button type="button" style={{ background: 'none', border: 0, color: '#fff', fontWeight: 600 }} onClick={event => { event.stopPropagation(); go(`/artists/${artist.artistId}`); }}>
                {artist.name}
              </button>
              <span style={{ opacity: 0.72 }}>{storyAgeLabel(photo.postedAtMs, Date.now())}</span>
              <div className="st-vactions">
                {!own ? (
                  <button type="button" className="st-iconbtn" aria-label={STORY_A11Y_MORE} onClick={event => { event.stopPropagation(); captureFill(); setMenu('menu'); }}>⋯</button>
                ) : null}
                <button type="button" className="st-iconbtn st-frame-close" aria-label={STORY_A11Y_CLOSE} onClick={event => { event.stopPropagation(); onClose(); }}>×</button>
              </div>
            </div>
          </>
        ) : null}
        {own && !menu ? (
          <div
            className="st-ownerbar"
            onPointerDown={event => event.stopPropagation()}
            onPointerUp={event => event.stopPropagation()}
            onClick={event => event.stopPropagation()}
          >
            <button type="button" onClick={() => { captureFill(); setMenu('delete'); }}>{STORY_DELETE}</button>
          </div>
        ) : null}
      </div>
      <button type="button" className="st-arrow" style={{ right: 'calc(50% - 250px)' }} aria-label={STORY_A11Y_NEXT} onClick={goNext}>›</button>
      {menu ? (
        <div className="st-scrim" onClick={() => setMenu(null)}>
          <div className="st-dialog" onClick={event => event.stopPropagation()}>
            {menu === 'menu' && !own ? (
              <>
                <button type="button" className="st-pick" onClick={() => {
                  if (!viewerId) { go('/signin'); return; }
                  setMenu('report');
                }}>{STORY_REPORT}</button>
                <button type="button" className="st-pick" onClick={() => {
                  if (!viewerId) { go('/signin'); return; }
                  void onBlock(photo.ownerId).then(onClose);
                }}>{blockArtistLabel(artist.name)}</button>
              </>
            ) : null}
            {menu === 'delete' ? (
              <>
                <h2>{STORY_DELETE_TITLE}</h2>
                <button type="button" className="st-pick" onClick={() => void onDelete(photo.id).then(onClose)}>{STORY_DELETE}</button>
                <button type="button" className="st-pick" onClick={() => setMenu(null)}>{STORY_CANCEL}</button>
              </>
            ) : null}
            {menu === 'report' ? (
              <>
                <h2>{STORY_REPORT}</h2>
                {REPORT_REASONS.map(reason => (
                  <button key={reason.id} type="button" className="st-pick" onClick={() => void onReport(photo.id, reason.id).then(() => setMenu(null))}>
                    {reason.label}
                  </button>
                ))}
              </>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

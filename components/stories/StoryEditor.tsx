'use client';

import { useEffect, useRef, useState } from 'react';
import {
  STORY_AA,
  STORY_DISCARD,
  STORY_DISCARD_TITLE,
  STORY_KEEP_EDITING,
  STORY_SHARE,
  STORY_A11Y_CLOSE,
  STORY_A11Y_TEXT,
} from '@/lib/stories/copy';
import {
  continueDrag,
  createPinchTracker,
  pinchPointerDown,
  pinchPointerMove,
  pinchPointerUp,
} from '@/lib/stories/gestures';
import { STORY_TEXT_MAX } from '@/lib/stories/model';
import { bakeStoryImage, type StoryTextLayer } from '@/lib/stories/bake';

export function StoryEditor({
  photoUrl,
  artistName,
  artistPhotoUrl,
  onClose,
  onShare,
}: {
  photoUrl: string;
  artistName: string;
  artistPhotoUrl: string | null;
  onClose: () => void;
  onShare: (file: Blob, text: string) => void;
}) {
  const [layer, setLayer] = useState<StoryTextLayer | null>(null);
  const [typing, setTyping] = useState(false);
  const [draft, setDraft] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [typeTop, setTypeTop] = useState<number | null>(null);
  const frame = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const layerRef = useRef<StoryTextLayer | null>(null);
  const typingRef = useRef(false);
  const draftRef = useRef('');
  const pinch = useRef(createPinchTracker());
  const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  const gestureMoved = useRef(false);
  layerRef.current = layer;
  typingRef.current = typing;
  draftRef.current = draft;

  useEffect(() => {
    const node = frame.current;
    if (!node) return;
    const blockZoom = (event: TouchEvent) => {
      if (event.touches.length >= 2) event.preventDefault();
    };
    const blockGesture = (event: Event) => event.preventDefault();
    node.addEventListener('touchmove', blockZoom, { passive: false });
    node.addEventListener('gesturestart', blockGesture);
    return () => {
      node.removeEventListener('touchmove', blockZoom);
      node.removeEventListener('gesturestart', blockGesture);
    };
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (typingRef.current) {
          finishType();
          return;
        }
        requestClose();
      }
      if ((event.key === 'Delete' || event.key === 'Backspace') && layerRef.current && !typingRef.current) {
        event.preventDefault();
        setLayer(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  useEffect(() => {
    if (typing) input.current?.focus();
  }, [typing]);

  useEffect(() => {
    if (!typing) {
      setTypeTop(null);
      return;
    }
    const update = () => {
      if (!window.matchMedia('(max-width: 1023px)').matches || !frame.current) {
        setTypeTop(null);
        return;
      }
      const viewport = window.visualViewport;
      const box = frame.current.getBoundingClientRect();
      const visibleTop = viewport?.offsetTop ?? 0;
      const visibleHeight = viewport?.height ?? window.innerHeight;
      const centerY = visibleTop + visibleHeight * 0.42;
      const pct = ((centerY - box.top) / Math.max(1, box.height)) * 100;
      setTypeTop(Math.min(68, Math.max(24, pct)));
    };
    update();
    window.visualViewport?.addEventListener('resize', update);
    window.visualViewport?.addEventListener('scroll', update);
    window.addEventListener('resize', update);
    return () => {
      window.visualViewport?.removeEventListener('resize', update);
      window.visualViewport?.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [typing]);

  const requestClose = () => {
    if (layerRef.current?.text.trim()) setConfirm(true);
    else onClose();
  };

  const startType = () => {
    setDraft(layerRef.current?.text ?? '');
    setTyping(true);
    if (!layerRef.current) setLayer({ text: '', x: 0.5, y: 0.5, scale: 1, rotation: 0 });
  };

  const finishType = () => {
    const text = draftRef.current.slice(0, STORY_TEXT_MAX);
    input.current?.blur();
    setTyping(false);
    if (!text.trim()) setLayer(null);
    else setLayer(current => ({ ...(current ?? { x: 0.5, y: 0.5, scale: 1, rotation: 0 }), text }));
  };

  const onFramePointerDown = (event: React.PointerEvent) => {
    if (typingRef.current) return;
    if (!layerRef.current?.text) return;
    const target = event.target as HTMLElement;
    if (target.closest('button') && !target.closest('.st-text')) return;
    frame.current?.setPointerCapture(event.pointerId);
    pinchPointerDown(pinch.current, event.pointerId, { x: event.clientX, y: event.clientY }, layerRef.current);
    gestureMoved.current = false;
    if (pinch.current.pointers.size >= 2) {
      drag.current = null;
      setDragging(true);
      return;
    }
    if (!target.closest('.st-text')) return;
    drag.current = { x: event.clientX, y: event.clientY, ox: layerRef.current.x, oy: layerRef.current.y };
    setDragging(true);
  };

  const onFramePointerMove = (event: React.PointerEvent) => {
    if (!frame.current || !layerRef.current) return;
    const pinched = pinchPointerMove(pinch.current, event.pointerId, { x: event.clientX, y: event.clientY });
    if (pinched) {
      gestureMoved.current = true;
      event.preventDefault();
      setLayer({ ...layerRef.current, ...pinched });
      return;
    }
    if (!drag.current || !pinch.current.pointers.has(event.pointerId)) return;
    const box = frame.current.getBoundingClientRect();
    const next = continueDrag(
      { x: drag.current.ox, y: drag.current.oy },
      event.clientX - drag.current.x,
      event.clientY - drag.current.y,
      { width: box.width, height: box.height }
    );
    if (next.x !== drag.current.ox || next.y !== drag.current.oy) gestureMoved.current = true;
    setLayer({ ...layerRef.current, x: next.x, y: next.y });
  };

  const onFramePointerUp = (event: React.PointerEvent) => {
    const wasPinch = pinch.current.pointers.size >= 2;
    pinchPointerUp(pinch.current, event.pointerId);
    if (wasPinch || !drag.current || !frame.current || !layerRef.current) {
      if (pinch.current.pointers.size === 0) setDragging(false);
      if (pinch.current.pointers.size < 2) drag.current = null;
      return;
    }
    const box = frame.current.getBoundingClientRect();
    const trashY = box.bottom - 50;
    if (event.clientY > trashY - 20 && Math.abs(event.clientX - (box.left + box.width / 2)) < 40) {
      setLayer(null);
    }
    drag.current = null;
    if (pinch.current.pointers.size === 0) setDragging(false);
  };

  const share = async () => {
    const file = await bakeStoryImage(photoUrl, layerRef.current);
    onShare(file, layerRef.current?.text ?? '');
  };

  const placed = layer ?? { text: '', x: 0.5, y: 0.5, scale: 1, rotation: 0 };

  return (
    <div className="st-editor" role="dialog" aria-label="Story editor">
      <div
        className="st-frame"
        ref={frame}
        onPointerDown={onFramePointerDown}
        onPointerMove={onFramePointerMove}
        onPointerUp={onFramePointerUp}
        onPointerCancel={onFramePointerUp}
        onClick={() => {
          if (gestureMoved.current) return;
          if (typingRef.current) {
            finishType();
            return;
          }
          startType();
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="st-blur" src={photoUrl} alt="" />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="st-photo" src={photoUrl} alt="" />
        <div className="st-topfade" />
        <div className="st-botfade" />
        <button
          type="button"
          className="st-iconbtn"
          style={{ top: 8, left: 8 }}
          aria-label={STORY_A11Y_CLOSE}
          onClick={event => {
            event.stopPropagation();
            if (typingRef.current) {
              finishType();
              return;
            }
            requestClose();
          }}
        >×</button>
        <button
          type="button"
          className="st-iconbtn st-aa"
          style={{ top: 8, right: 8 }}
          aria-label={STORY_A11Y_TEXT}
          onClick={event => {
            event.stopPropagation();
            if (typingRef.current) {
              finishType();
              return;
            }
            startType();
          }}
        >{STORY_AA}</button>
        {typing ? <div className="st-count">{draft.length}/{STORY_TEXT_MAX}</div> : null}
        {typing ? (
          <div
            className="st-type"
            data-value={draft}
            style={{
              left: `${placed.x * 100}%`,
              top: `${(typeTop ?? placed.y * 100)}%`,
              transform: `translate(-50%, -50%) rotate(${placed.rotation}deg) scale(${placed.scale})`,
            }}
            onPointerDown={event => event.stopPropagation()}
            onClick={event => event.stopPropagation()}
          >
            <textarea
              ref={input}
              autoFocus
              value={draft}
              maxLength={STORY_TEXT_MAX}
              rows={1}
              cols={1}
              aria-label={STORY_A11Y_TEXT}
              onChange={event => setDraft(event.target.value.slice(0, STORY_TEXT_MAX))}
            />
          </div>
        ) : null}
        {layer?.text && !typing ? (
          <div
            className="st-text"
            style={{
              left: `${layer.x * 100}%`,
              top: `${layer.y * 100}%`,
              transform: `translate(-50%, -50%) rotate(${layer.rotation}deg) scale(${layer.scale})`,
              touchAction: 'none',
            }}
            onClick={event => {
              event.stopPropagation();
              if (!gestureMoved.current) startType();
            }}
          >
            {layer.text}
            <button
              type="button"
              className="st-handle"
              aria-label="Resize and rotate text"
              onPointerDown={event => {
                event.stopPropagation();
                const startX = event.clientX;
                const startY = event.clientY;
                const start = layerRef.current;
                if (!start) return;
                const move = (next: PointerEvent) => {
                  const dx = next.clientX - startX;
                  const dy = next.clientY - startY;
                  setLayer({
                    ...start,
                    scale: Math.min(2.2, Math.max(0.5, start.scale + dx / 120)),
                    rotation: start.rotation + dy / 2,
                  });
                };
                const up = () => {
                  window.removeEventListener('pointermove', move);
                  window.removeEventListener('pointerup', up);
                };
                window.addEventListener('pointermove', move);
                window.addEventListener('pointerup', up);
              }}
              onClick={event => event.stopPropagation()}
            />
          </div>
        ) : null}
        {dragging ? <div className="st-trash" aria-hidden="true">🗑</div> : null}
        {!typing ? (
          <button type="button" className="st-share" onClick={event => { event.stopPropagation(); void share(); }}>
            {artistPhotoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={artistPhotoUrl} alt="" />
            ) : <span className="st-face" style={{ width: 36, height: 36 }} />}
            {STORY_SHARE}
          </button>
        ) : null}
      </div>
      {confirm ? (
        <div className="st-scrim" style={{ zIndex: 96 }}>
          <div className="st-dialog">
            <h2>{STORY_DISCARD_TITLE}</h2>
            <button type="button" className="st-pick" onClick={onClose}>{STORY_DISCARD}</button>
            <button type="button" className="st-pick" onClick={() => setConfirm(false)}>{STORY_KEEP_EDITING}</button>
          </div>
        </div>
      ) : null}
      <span className="sr-only">{artistName}</span>
    </div>
  );
}

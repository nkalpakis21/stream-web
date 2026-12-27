'use client';

import { useEffect, useRef, useState } from 'react';
import {
  STORY_AA,
  STORY_DISCARD,
  STORY_DISCARD_TITLE,
  STORY_DONE,
  STORY_KEEP_EDITING,
  STORY_SHARE,
  STORY_TYPE,
  STORY_A11Y_CLOSE,
  STORY_A11Y_TEXT,
} from '@/lib/stories/copy';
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
  const frame = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') requestClose();
      if ((event.key === 'Delete' || event.key === 'Backspace') && layer && !typing) {
        event.preventDefault();
        setLayer(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const requestClose = () => {
    if (layer?.text.trim()) setConfirm(true);
    else onClose();
  };

  const startType = () => {
    setDraft(layer?.text ?? '');
    setTyping(true);
    if (!layer) setLayer({ text: '', x: 0.5, y: 0.5, scale: 1, rotation: 0 });
  };

  const finishType = () => {
    const text = draft.slice(0, STORY_TEXT_MAX);
    setTyping(false);
    if (!text.trim()) setLayer(null);
    else setLayer(current => ({ ...(current ?? { x: 0.5, y: 0.5, scale: 1, rotation: 0 }), text }));
  };

  const onPointerDown = (event: React.PointerEvent) => {
    if (!layer || typing) return;
    (event.target as HTMLElement).setPointerCapture(event.pointerId);
    drag.current = { x: event.clientX, y: event.clientY, ox: layer.x, oy: layer.y };
    setDragging(true);
  };

  const onPointerMove = (event: React.PointerEvent) => {
    if (!drag.current || !frame.current || !layer) return;
    const box = frame.current.getBoundingClientRect();
    const x = Math.min(0.92, Math.max(0.08, drag.current.ox + (event.clientX - drag.current.x) / box.width));
    const y = Math.min(0.92, Math.max(0.08, drag.current.oy + (event.clientY - drag.current.y) / box.height));
    setLayer({ ...layer, x, y });
  };

  const onPointerUp = (event: React.PointerEvent) => {
    if (!drag.current || !frame.current || !layer) {
      setDragging(false);
      drag.current = null;
      return;
    }
    const box = frame.current.getBoundingClientRect();
    const trashY = box.bottom - 50;
    if (event.clientY > trashY - 20 && Math.abs(event.clientX - (box.left + box.width / 2)) < 40) {
      setLayer(null);
    }
    drag.current = null;
    setDragging(false);
  };

  const share = async () => {
    const file = await bakeStoryImage(photoUrl, layer);
    onShare(file, layer?.text ?? '');
  };

  return (
    <div className="st-editor" role="dialog" aria-label="Story editor">
      <div className="st-frame" ref={frame} onClick={() => { if (!typing) startType(); }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="st-blur" src={photoUrl} alt="" />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="st-photo" src={photoUrl} alt="" />
        <div className="st-topfade" />
        <div className="st-botfade" />
        <button type="button" className="st-iconbtn" style={{ top: 8, left: 8 }} aria-label={STORY_A11Y_CLOSE} onClick={event => { event.stopPropagation(); requestClose(); }}>×</button>
        <button type="button" className="st-iconbtn st-aa" style={{ top: 8, right: 8 }} aria-label={STORY_A11Y_TEXT} onClick={event => { event.stopPropagation(); startType(); }}>{STORY_AA}</button>
        {typing ? <div className="st-count">{draft.length}/{STORY_TEXT_MAX}</div> : null}
        {typing ? (
          <textarea
            autoFocus
            value={draft}
            maxLength={STORY_TEXT_MAX}
            placeholder={STORY_TYPE}
            onChange={event => setDraft(event.target.value.slice(0, STORY_TEXT_MAX))}
            onClick={event => event.stopPropagation()}
            style={{
              position: 'absolute',
              left: '7%',
              right: '7%',
              top: '42%',
              background: 'transparent',
              border: 0,
              color: '#fff',
              font: '700 32px Figtree, sans-serif',
              textAlign: 'center',
              resize: 'none',
              outline: 'none',
              zIndex: 4,
            }}
          />
        ) : null}
        {typing ? (
          <button type="button" className="st-share" style={{ bottom: 42 }} onClick={event => { event.stopPropagation(); finishType(); }}>{STORY_DONE}</button>
        ) : null}
        {layer?.text && !typing ? (
          <div
            className="st-text"
            style={{
              left: `${layer.x * 100}%`,
              top: `${layer.y * 100}%`,
              transform: `translate(-50%, -50%) rotate(${layer.rotation}deg) scale(${layer.scale})`,
            }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onClick={event => event.stopPropagation()}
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
                const start = layer;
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

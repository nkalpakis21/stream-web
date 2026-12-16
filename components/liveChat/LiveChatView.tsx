'use client';

import { useState } from 'react';
import { CommentSafetyView, type CommentSafetyStep } from '@/components/comments/CommentSafetyView';
import type { ReportReason } from '@/lib/safety/reportPayload';
import {
  LIVE_CHAT_EMPTY_COPY,
  LIVE_CHAT_FAIL_COPY,
  LIVE_CHAT_TEXT_MAX,
  formatLiveChatTime,
  liveChatInitials,
  visibleViewerCount,
} from '@/lib/liveChat/shared';
import type { LiveChatRow, LiveChatState } from '@/components/liveChat/useLiveChat';
import './live-chat.css';

function HeartIcon({ filled, size = 16 }: { filled: boolean; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M12 20.5s-7.5-4.6-9.3-9.2C1.4 8 3.4 4.5 7 4.5c2 0 3.6 1.1 5 3 1.4-1.9 3-3 5-3 3.6 0 5.6 3.5 4.3 6.8-1.8 4.6-9.3 9.2-9.3 9.2z"
        fill={filled ? 'currentColor' : 'none'}
        stroke={filled ? 'none' : 'currentColor'}
        strokeWidth="1.8"
      />
    </svg>
  );
}

function EyeIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function SendIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 19V5M5 12l7-7 7 7" />
    </svg>
  );
}

function Collage({ covers }: { covers: string[] }) {
  const art = covers.filter(Boolean).slice(0, 8);
  if (art.length === 0) return null;
  return (
    <div className="lc-collage" aria-hidden="true">
      {art.map(url => (
        <span key={url} style={{ backgroundImage: `url("${url}")` }} />
      ))}
    </div>
  );
}

function Avatar({ name, photo }: { name: string; photo: string | null }) {
  return (
    <span
      className="lc-av"
      aria-hidden="true"
      style={photo ? { backgroundImage: `url(${photo})`, color: 'transparent' } : undefined}
    >
      {liveChatInitials(name)}
    </span>
  );
}

export function LiveChatFrame({
  variant,
  chat,
  covers,
  onExpand,
}: {
  variant: 'card' | 'rail';
  chat: LiveChatState;
  covers: string[];
  onExpand?: () => void;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [menu, setMenu] = useState<LiveChatRow | null>(null);
  const [safety, setSafety] = useState<CommentSafetyStep | null>(null);
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [safetyError, setSafetyError] = useState<string | null>(null);
  const count = visibleViewerCount(chat.viewers);
  const now = Date.now();

  if (!chat.enabled) return null;

  const closeSafety = () => {
    setSafety(null);
    setReason(null);
    setNote('');
    setSafetyError(null);
    setMenu(null);
  };

  return (
    <section className={variant === 'card' ? 'lc-card' : 'lc-rail'} aria-label="Live chat">
      <Collage covers={covers} />
      <div className={variant === 'rail' ? 'lc-shade' : 'lc-shade'} />
      <div className="lc-head">
        <span className="lc-live">Live</span>
        {count != null ? (
          <span className="lc-eye">
            <EyeIcon />
            {count}
          </span>
        ) : null}
        <span className="lc-title">Live chat</span>
        <span className="lc-grow" />
        {variant === 'card' && onExpand ? (
          <button type="button" className="lc-icon-btn" aria-label="Open live chat" onClick={onExpand}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
            </svg>
          </button>
        ) : null}
      </div>
      <div className="lc-list" role="log" aria-label="Live chat messages" aria-busy={chat.loading}>
        {chat.loading ? (
          <div aria-hidden="true">
            <div className="lc-skel" />
            <div className="lc-skel" />
            <span className="lc-sr">Loading live chat</span>
          </div>
        ) : chat.visible.length === 0 ? (
          <p className="lc-empty">{LIVE_CHAT_EMPTY_COPY}</p>
        ) : (
          chat.visible.slice(variant === 'card' ? -2 : 0).map(message => (
            <MessageRow
              key={message.id}
              message={message}
              now={now}
              liked={chat.liked[message.id] === true}
              mine={chat.viewerId === message.authorId}
              admin={chat.admin}
              open={openId === message.id}
              onOpen={() => setOpenId(current => (current === message.id ? null : message.id))}
              onLike={() => void chat.like(message)}
              onReply={() => {
                chat.beginReply(message);
                setOpenId(null);
                setMenu(null);
              }}
              onMenu={() => setMenu(message)}
            />
          ))
        )}
      </div>
      {menu && openId === menu.id ? (
        <div className="lc-menu" role="menu" aria-label="Comment actions">
          {chat.viewerId !== menu.authorId ? (
            <>
              <button type="button" role="menuitem" onClick={() => { chat.beginReply(menu); setMenu(null); }}>
                Reply
              </button>
              <button type="button" role="menuitem" onClick={() => { setSafety('report'); }}>
                Report comment
              </button>
              <button type="button" role="menuitem" className="is-danger" onClick={() => setSafety('block')}>
                Block {menu.authorName}
              </button>
            </>
          ) : null}
          {chat.admin ? (
            <button
              type="button"
              role="menuitem"
              className="is-danger"
              onClick={() => {
                void chat.remove(menu.id);
                setMenu(null);
              }}
            >
              Remove comment
            </button>
          ) : null}
        </div>
      ) : null}
      {chat.reply ? (
        <div className="lc-chip">
          <div style={{ flex: 1, minWidth: 0 }}>
            Replying to {chat.reply.authorName}
            <span>{chat.reply.text}</span>
          </div>
          <button type="button" className="lc-icon-btn" aria-label="Cancel reply" onClick={() => chat.setReply(null)}>
            ×
          </button>
        </div>
      ) : null}
      {chat.failed ? (
        <button type="button" className="lc-fail" onClick={() => void chat.send()}>
          {LIVE_CHAT_FAIL_COPY}
        </button>
      ) : null}
      <form
        className="lc-compose"
        onSubmit={event => {
          event.preventDefault();
          const input = event.currentTarget.querySelector('input');
          if (input) chat.fieldRef.current = input;
          void chat.send();
        }}
      >
        <input
          className="lc-field"
          value={chat.draft}
          maxLength={LIVE_CHAT_TEXT_MAX}
          placeholder="Say something…"
          aria-label="Say something"
          enterKeyHint="send"
          onFocus={event => {
            chat.fieldRef.current = event.currentTarget;
          }}
          onChange={event => chat.setDraft(event.target.value)}
          onKeyDown={event => {
            if (event.key === 'Enter') {
              event.preventDefault();
              void chat.send();
            }
          }}
        />
        <button type="button" className="lc-icon-btn" aria-label="Send a heart" onClick={chat.floatHeart}>
          <HeartIcon filled={false} size={24} />
        </button>
        <button
          type="submit"
          className={chat.draft.trim() ? 'lc-send is-ready' : 'lc-send'}
          aria-label="Send"
          disabled={!chat.draft.trim() || chat.sending}
        >
          <SendIcon />
        </button>
      </form>
      <div className="lc-hearts" aria-hidden="true">
        {chat.hearts.map((id, index) => (
          <span key={id} className="lc-floater" style={{ left: (index % 3) * 8, color: index % 2 ? '#E8E6F2' : '#FF4D6A' }}>
            <HeartIcon filled size={14 + (index % 3) * 2} />
          </span>
        ))}
      </div>
      {safety && menu ? (
        <CommentSafetyView
          step={safety}
          authorName={menu.authorName}
          reason={reason}
          note={note}
          error={safetyError}
          busy={busy}
          onDismiss={closeSafety}
          onReport={() => setSafety('report')}
          onAskBlock={() => setSafety('block')}
          onConfirmBlock={() => {
            setBusy(true);
            void chat.block(menu.authorId).then(ok => {
              setBusy(false);
              if (!ok) setSafetyError("Couldn't block. Try again.");
              else closeSafety();
            });
          }}
          onSelectReason={setReason}
          onNote={setNote}
          onSubmitReport={() => {
            if (!reason) return;
            setBusy(true);
            void chat.report(menu.id, reason, note).then(ok => {
              setBusy(false);
              if (!ok) setSafetyError("Couldn't send that report. Try again.");
              else setSafety('thanks');
            });
          }}
        />
      ) : null}
    </section>
  );
}

function MessageRow({
  message,
  now,
  liked,
  mine,
  admin,
  open,
  onOpen,
  onLike,
  onReply,
  onMenu,
}: {
  message: LiveChatRow;
  now: number;
  liked: boolean;
  mine: boolean;
  admin: boolean;
  open: boolean;
  onOpen: () => void;
  onLike: () => void;
  onReply: () => void;
  onMenu: () => void;
}) {
  const showCluster = !mine || admin;
  return (
    <div className={open ? 'lc-row is-open' : 'lc-row'}>
      <button
        type="button"
        onClick={onOpen}
        aria-label={`${message.authorName}. ${message.text}`}
        style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 12, background: 'transparent', border: 0, color: 'inherit', textAlign: 'left', padding: 0 }}
      >
        <Avatar name={message.authorName} photo={message.authorPhotoUrl} />
        <span className="lc-body">
          <span className="lc-name">
            {message.authorName}
            <span className="lc-time">{formatLiveChatTime(message.createdAtMs, now)}</span>
          </span>
          {message.replyToName ? <span className="lc-reply">replying to {message.replyToName}</span> : null}
          <span className="lc-text">{message.text}</span>
        </span>
      </button>
      <button
        type="button"
        className={liked ? 'lc-like is-on' : 'lc-like'}
        aria-label={liked ? `Unlike comment, ${message.likeCount}` : `Like comment, ${message.likeCount}`}
        aria-pressed={liked}
        onClick={onLike}
      >
        <HeartIcon filled={liked} />
        <span>{message.likeCount > 0 ? message.likeCount : ''}</span>
      </button>
      {showCluster ? (
        <div className="lc-cluster">
          {!mine ? (
            <button type="button" onClick={onReply}>Reply</button>
          ) : null}
          <button type="button" aria-label={liked ? 'Unlike' : 'Like'} onClick={onLike}>
            <HeartIcon filled={liked} />
            {message.likeCount > 0 ? message.likeCount : ''}
          </button>
          <button type="button" aria-label={`Comment options, ${message.authorName}`} aria-expanded={open} onClick={onMenu}>
            ···
          </button>
        </div>
      ) : null}
    </div>
  );
}

export function LiveChatSlot({
  chat,
  covers,
}: {
  chat: LiveChatState;
  covers: string[];
}) {
  const [expanded, setExpanded] = useState(false);
  if (!chat.enabled) return null;
  return (
    <>
      <div className="min-[1024px]:hidden">
        <LiveChatFrame variant="card" chat={chat} covers={covers} onExpand={() => setExpanded(true)} />
      </div>
      <aside className="lc-rail-slot hidden min-[1024px]:col-start-2 min-[1024px]:row-start-1 min-[1024px]:block">
        <LiveChatFrame variant="rail" chat={chat} covers={covers} />
      </aside>
      {expanded ? (
        <div className="lc-open" role="dialog" aria-label="Live chat">
          <button type="button" className="lc-icon-btn" style={{ position: 'absolute', right: 8, top: 8, zIndex: 5 }} aria-label="Close live chat" onClick={() => setExpanded(false)}>
            ×
          </button>
          <LiveChatFrame variant="rail" chat={chat} covers={covers} />
        </div>
      ) : null}
    </>
  );
}

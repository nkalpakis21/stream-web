'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Sparkles, X, ArrowUp, Music, Plus, Check, RefreshCw } from 'lucide-react';
import { SONG_HELPER_COPY, counterLabel, revisionHelper, startingFrom } from '@/lib/songHelper/copy';
import {
  openSongHelperSession,
  saveSongHelperEdit,
  sendSongHelperTurn,
  applySongHelperVersion,
  type SongHelperMessageView,
  type SongHelperSessionView,
  type SongHelperVersionView,
} from '@/lib/songHelper/client';
import { appendStyleToPrompt, combinedPromptLength } from '@/lib/create/songRules';
import { SONG_LYRICS_MAX, SONG_PROMPT_MAX } from '@/lib/create/limits';

export type SongHelperFill = {
  artistId: string | null;
  title: string | null;
  prompt: string;
  lyrics: string;
  sessionId: string;
  versionId: string;
};

type Props = {
  open: boolean;
  token: string | null;
  artistId: string;
  artistName: string;
  artistAvatar?: string | null;
  sourceSongId?: string;
  sourceSongTitle?: string;
  formDirty: boolean;
  onClose: () => void;
  onUse: (fill: SongHelperFill) => void;
  preview?: {
    session: SongHelperSessionView;
    messages: SongHelperMessageView[];
    versions: SongHelperVersionView[];
  };
};

const STARTER_ICONS = [Music, Plus, Check, RefreshCw];

export function SongHelperPanel({
  open,
  token,
  artistId,
  artistName,
  artistAvatar,
  sourceSongId,
  sourceSongTitle,
  formDirty,
  onClose,
  onUse,
  preview,
}: Props) {
  const [session, setSession] = useState<SongHelperSessionView | null>(null);
  const [messages, setMessages] = useState<SongHelperMessageView[]>([]);
  const [versions, setVersions] = useState<SongHelperVersionView[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [capped, setCapped] = useState(false);
  const [failedText, setFailedText] = useState<string | null>(null);
  const [lyricsOpen, setLyricsOpen] = useState<Record<string, boolean>>({});
  const [confirmVersion, setConfirmVersion] = useState<SongHelperVersionView | null>(null);
  const [handoff, setHandoff] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const reduceMotion =
    typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  useEffect(() => {
    if (preview) {
      setSession(preview.session);
      setMessages(preview.messages);
      setVersions(preview.versions);
      return;
    }
    if (!open || !token || !artistId) return;
    let cancelled = false;
    setError(null);
    void openSongHelperSession(token, {
      artistId,
      sourceSongId,
    })
      .then(body => {
        if (cancelled) return;
        setSession(body.session);
        setMessages(body.messages);
        setVersions(body.versions);
      })
      .catch(err => {
        if (!cancelled) setError(err instanceof Error ? err.message : SONG_HELPER_COPY.error);
      });
    return () => {
      cancelled = true;
    };
  }, [open, token, artistId, sourceSongId, preview]);

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight });
  }, [messages, busy]);

  const starters = sourceSongId ? SONG_HELPER_COPY.revisionStarters : SONG_HELPER_COPY.starters;
  const empty = messages.length === 0;

  async function send(text: string) {
    if (!token || !session || capped || busy) return;
    const message = text.trim();
    if (!message) return;
    setBusy(true);
    setError(null);
    setFailedText(null);
    setDraft('');
    try {
      const body = await sendSongHelperTurn(token, {
        sessionId: session.id,
        message,
        timeZoneOffsetMinutes: new Date().getTimezoneOffset(),
      });
      setSession(body.session);
      setMessages(body.messages);
      setVersions(body.versions);
      const switchedId = body.proposal ? null : body.session.currentVersionId;
      const switched =
        switchedId && switchedId !== session.currentVersionId
          ? body.versions.find(version => version.id === switchedId) ?? null
          : null;
      if (switched) await applyVersion(switched, body.session.id);
    } catch (err) {
      const cappedHit = Boolean(err && typeof err === 'object' && 'capped' in err && (err as { capped?: boolean }).capped);
      if (cappedHit) {
        setCapped(true);
        setError(SONG_HELPER_COPY.dailyCap);
      } else {
        setFailedText(message);
        setError(SONG_HELPER_COPY.error);
        setDraft(message);
      }
    } finally {
      setBusy(false);
    }
  }

  async function applyVersion(version: SongHelperVersionView, sessionId = session?.id) {
    if (!sessionId) return;
    if (formDirty && !confirmVersion) {
      setConfirmVersion(version);
      return;
    }
    setConfirmVersion(null);
    if (preview) {
      setVersions(current => current.map(item => (item.id === version.id ? { ...item, used: true } : item)));
      onUse({
        artistId: version.artistId,
        title: version.title,
        prompt: appendStyleToPrompt(version.prompt, version.style),
        lyrics: version.lyrics,
        sessionId,
        versionId: version.id,
      });
      setHandoff(true);
      if (window.matchMedia('(max-width: 1023px)').matches) setCollapsed(true);
      window.requestAnimationFrame(() => {
        scroller.current?.scrollTo({ top: scroller.current.scrollHeight });
      });
      return;
    }
    if (!token) return;
    const body = await applySongHelperVersion(token, { sessionId, versionId: version.id });
    setSession(body.session);
    setVersions(body.versions);
    const prompt = appendStyleToPrompt(version.prompt, version.style);
    onUse({
      artistId: version.artistId,
      title: version.title,
      prompt,
      lyrics: version.lyrics,
      sessionId,
      versionId: version.id,
    });
    setHandoff(true);
    window.requestAnimationFrame(() => {
      scroller.current?.scrollTo({ top: scroller.current.scrollHeight });
    });
    const mobile = window.matchMedia('(max-width: 1023px)').matches;
    if (mobile) setCollapsed(true);
    const generate = document.querySelector<HTMLButtonElement>('button[type="submit"]');
    generate?.focus();
    generate?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' });
  }

  if (!open) return null;

  if (collapsed) {
    return (
      <button
        type="button"
        aria-label={SONG_HELPER_COPY.addedToForm}
        onClick={() => setCollapsed(false)}
        className="fixed inset-x-4 bottom-[calc(var(--tab-h,56px)+16px)] z-[80] flex h-[52px] items-center justify-between rounded-xl border border-[#2A2A38] bg-[#1C1C28] px-4 text-[15px] font-semibold text-[#F5F4F8] lg:hidden"
        style={{
          transition: reduceMotion
            ? 'opacity 160ms ease'
            : 'transform 320ms cubic-bezier(0.2, 0.8, 0.2, 1), opacity 320ms cubic-bezier(0.2, 0.8, 0.2, 1)',
        }}
      >
        {SONG_HELPER_COPY.addedToForm}
        <span aria-hidden>⌃</span>
      </button>
    );
  }

  const panel = (
    <section
      role="dialog"
      aria-label={SONG_HELPER_COPY.title}
      className="flex h-full min-h-0 flex-col overflow-hidden bg-[#14141C] text-[#F5F4F8]"
    >
      <header className="flex h-14 shrink-0 items-center border-b border-[#2A2A38] px-2 pl-4 lg:h-[60px]">
        <Sparkles className="h-5 w-5 text-[#6D5CFF]" aria-hidden />
        <h2 className="ml-2 flex-1 font-playfair text-[20px] font-semibold leading-[26px]">
          {SONG_HELPER_COPY.title}
        </h2>
        <button
          type="button"
          aria-label={SONG_HELPER_COPY.close}
          onClick={onClose}
          className="inline-flex h-11 w-11 items-center justify-center rounded-xl"
        >
          <X className="h-5 w-5" />
        </button>
      </header>

      <div ref={scroller} className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto px-4 py-3">
        {sourceSongTitle ? (
          <div className="rounded-xl border border-[#2A2A38] bg-[#1C1C28] px-3 py-2.5">
            <p className="text-sm font-semibold">{startingFrom(sourceSongTitle)}</p>
            <p className="text-xs text-[#8B8896]">
              {artistName} · {SONG_HELPER_COPY.revisionStay}
            </p>
          </div>
        ) : null}

        {empty ? (
          <div>
            <p className="font-playfair text-[20px] font-semibold">
              {sourceSongTitle ? revisionHelper(sourceSongTitle) : SONG_HELPER_COPY.firstOpenTitle}
            </p>
            {!sourceSongTitle ? (
              <p className="mt-2 text-[15px] leading-[21px] text-[#8B8896]">{SONG_HELPER_COPY.firstOpenBody}</p>
            ) : null}
            <div className="mt-4 flex flex-col gap-2">
              {starters.map((label, index) => {
                const Icon = STARTER_ICONS[index] ?? Music;
                return (
                  <button
                    key={label}
                    type="button"
                    aria-label={label}
                    onClick={() => void send(label)}
                    className="flex min-h-[52px] w-full items-center gap-3 rounded-xl border border-[#2A2A38] bg-[#14141C] px-3.5 text-left text-[15px] font-semibold"
                  >
                    <Icon className="h-[18px] w-[18px] text-[#8B8896]" aria-hidden />
                    <span className="flex-1">{label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}

        {messages.map(message => {
          const version = versions.find(item => item.id === message.versionId) ?? null;
          if (message.role === 'user') {
            return (
              <div
                key={message.id}
                className="ml-auto max-w-[78%] rounded-xl bg-[#1C1C28] px-3.5 py-2.5 text-[15px] leading-[21px]"
              >
                {message.text}
              </div>
            );
          }
          return (
            <div key={message.id} className="flex flex-col gap-3">
              <div className="flex items-start gap-2">
                <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[#978FD0]" aria-hidden />
                <p className="text-[15px] leading-[21px]">{message.text}</p>
              </div>
              {version ? (
                <ProposalCard
                  version={version}
                  artistAvatar={artistAvatar}
                  lyricsOpen={lyricsOpen[version.id] === true}
                  onToggleLyrics={() =>
                    setLyricsOpen(prev => ({ ...prev, [version.id]: !prev[version.id] }))
                  }
                  onUse={() => void applyVersion(version)}
                  onKeep={() => undefined}
                  current={session?.currentVersionId === version.id}
                />
              ) : null}
            </div>
          );
        })}

        {busy ? (
          <p className="text-sm text-[#8B8896]" aria-live="polite">
            {SONG_HELPER_COPY.writing}
          </p>
        ) : null}
        {handoff ? (
          <p className="text-sm text-[#E8E6F2]">{SONG_HELPER_COPY.addedToFormDesktop}</p>
        ) : null}
        {error ? (
          <div role="alert" className="rounded-xl border border-[#FF4D6A]/40 px-3 py-2 text-sm">
            <p>{error}</p>
            {failedText ? (
              <button
                type="button"
                aria-label={SONG_HELPER_COPY.tryAgain}
                onClick={() => void send(failedText)}
                className="mt-2 inline-flex min-h-11 items-center rounded-xl bg-[#E8E6F2] px-4 text-sm font-semibold text-[#0A0A10]"
              >
                {SONG_HELPER_COPY.tryAgain}
              </button>
            ) : null}
          </div>
        ) : null}
        {capped ? (
          <p role="status" className="text-sm text-[#8B8896]">
            {SONG_HELPER_COPY.dailyCap}
          </p>
        ) : null}
      </div>

      {confirmVersion ? (
        <div className="border-t border-[#2A2A38] px-4 py-3">
          <p className="text-sm">{SONG_HELPER_COPY.confirmReplace}</p>
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              onClick={() => void applyVersion(confirmVersion)}
              className="inline-flex min-h-11 flex-1 items-center justify-center rounded-xl bg-[#E8E6F2] text-sm font-semibold text-[#0A0A10]"
            >
              {SONG_HELPER_COPY.replace}
            </button>
            <button
              type="button"
              onClick={() => setConfirmVersion(null)}
              className="inline-flex min-h-11 flex-1 items-center justify-center rounded-xl text-sm font-semibold text-[#E8E6F2]"
            >
              {SONG_HELPER_COPY.cancel}
            </button>
          </div>
        </div>
      ) : null}

      <form
        className="flex shrink-0 items-end gap-2 border-t border-[#2A2A38] px-3 py-2"
        onSubmit={event => {
          event.preventDefault();
          void send(draft);
        }}
      >
        <label className="sr-only" htmlFor="song-helper-message">
          {SONG_HELPER_COPY.composerPlaceholder}
        </label>
        <textarea
          id="song-helper-message"
          rows={1}
          value={draft}
          disabled={capped || busy}
          onChange={event => setDraft(event.target.value)}
          placeholder={capped ? SONG_HELPER_COPY.cappedComposer : SONG_HELPER_COPY.composerPlaceholder}
          className="min-h-12 flex-1 resize-none rounded-xl border border-[#2A2A38] bg-[#1C1C28] px-3.5 py-2.5 text-[15px] text-[#F5F4F8] placeholder:text-[#8B8896] focus:outline-none focus:ring-2 focus:ring-[#E8E6F2]"
        />
        <button
          type="submit"
          aria-label={SONG_HELPER_COPY.send}
          disabled={capped || busy || !draft.trim()}
          tabIndex={capped || busy || !draft.trim() ? -1 : 0}
          className="inline-flex h-12 w-12 items-center justify-center rounded-xl bg-[#E8E6F2] text-[#0A0A10] disabled:bg-[#2A2A38] disabled:text-[#8B8896]"
        >
          <ArrowUp className="h-5 w-5" />
        </button>
      </form>
    </section>
  );

  return (
    <>
      <div
        className="fixed inset-0 z-[80] bg-[#0A0A10] pb-[calc(var(--tab-h,56px)+72px)] lg:hidden lg:pb-0"
        style={{
          transition: reduceMotion
            ? 'opacity 160ms ease'
            : 'transform 320ms cubic-bezier(0.2, 0.8, 0.2, 1), opacity 320ms cubic-bezier(0.2, 0.8, 0.2, 1)',
        }}
      >
        {panel}
      </div>
      <div className="fixed right-6 top-[88px] z-30 hidden h-[616px] w-[400px] overflow-hidden rounded-xl border border-[#2A2A38] lg:block">
        {panel}
      </div>
    </>
  );
}

function ProposalCard({
  version,
  artistAvatar,
  lyricsOpen,
  onToggleLyrics,
  onUse,
  onKeep,
}: {
  version: SongHelperVersionView;
  artistAvatar?: string | null;
  lyricsOpen: boolean;
  onToggleLyrics: () => void;
  onUse: () => void;
  onKeep: () => void;
  current: boolean;
}) {
  const promptCount = combinedPromptLength(version.prompt, version.style);
  const lyricsPreview = useMemo(() => version.lyrics.split('\n').slice(0, 2).join('\n'), [version.lyrics]);
  return (
    <article
      aria-label="Song proposal. Nothing is made yet."
      className="overflow-hidden rounded-xl border border-[#2A2A38] bg-[#0F0F16]"
    >
      <div className="flex items-center gap-2 px-3.5 pt-3">
        <Sparkles className="h-4 w-4 text-[#6D5CFF]" aria-hidden />
        <p className="flex-1 text-[15px] font-semibold">{SONG_HELPER_COPY.proposal}</p>
        <p className="text-xs text-[#8B8896]">
          {version.edited ? SONG_HELPER_COPY.edited : SONG_HELPER_COPY.nothingMade}
        </p>
      </div>
      <div className="flex items-center gap-2.5 border-t border-[#1F1F2B] px-3.5 py-2.5">
        <span className="w-11 text-xs font-semibold text-[#8B8896]">Artist</span>
        {artistAvatar ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={artistAvatar} alt="" className="h-7 w-7 rounded-full object-cover" />
        ) : (
          <span className="h-7 w-7 rounded-full bg-[#1C1C28]" />
        )}
        <span className="text-sm font-medium">{version.artistName}</span>
        <span className="ml-auto text-xs text-[#8B8896]">{SONG_HELPER_COPY.suggested}</span>
      </div>
      <Field
        label="Prompt"
        value={version.prompt}
        count={promptCount}
        max={SONG_PROMPT_MAX}
        kind="Prompt"
      />
      <Field
        label={SONG_HELPER_COPY.styleOrMood}
        value={version.style}
        count={version.style.length}
        max={SONG_PROMPT_MAX}
        kind="Style"
      />
      <div className="border-t border-[#1F1F2B] px-3.5 py-2.5">
        <div className="mb-1 flex justify-between text-xs">
          <span className="font-semibold text-[#8B8896]">Lyrics</span>
          <span
            className={version.lyrics.length > SONG_LYRICS_MAX ? 'text-[#FF4D6A]' : 'text-[#8B8896]'}
            aria-label={counterLabel('Lyrics', version.lyrics.length, SONG_LYRICS_MAX)}
          >
            {version.lyrics.length} / 5,000
          </span>
        </div>
        <p className="whitespace-pre-wrap text-sm leading-5 text-[#D9D7E2]">
          {lyricsOpen ? version.lyrics : lyricsPreview}
        </p>
        {version.lyrics.split('\n').length > 2 ? (
          <button
            type="button"
            aria-label={lyricsOpen ? SONG_HELPER_COPY.showFewerLyrics : SONG_HELPER_COPY.showAllLyrics}
            onClick={onToggleLyrics}
            className="mt-1 inline-flex min-h-11 items-center text-[13px] font-semibold text-[#E8E6F2]"
          >
            {lyricsOpen ? SONG_HELPER_COPY.showLess : SONG_HELPER_COPY.showAll}
          </button>
        ) : null}
      </div>
      {version.shortened ? (
        <p className="px-3.5 pb-2 text-xs text-[#8B8896]">{SONG_HELPER_COPY.shortened}</p>
      ) : null}
      <div className="border-t border-[#1F1F2B] px-3.5 py-2">
        <button
          type="button"
          aria-label="Use this proposal. Fills the song form."
          disabled={version.used}
          onClick={onUse}
          className="flex h-12 w-full items-center justify-center rounded-xl bg-[#E8E6F2] text-[15px] font-semibold text-[#0A0A10] disabled:opacity-55"
        >
          {version.used ? SONG_HELPER_COPY.used : SONG_HELPER_COPY.useThis}
        </button>
        <button
          type="button"
          aria-label={SONG_HELPER_COPY.keepChatting}
          onClick={onKeep}
          className="flex h-11 w-full items-center justify-center text-[15px] font-semibold text-[#E8E6F2]"
        >
          {SONG_HELPER_COPY.keepChatting}
        </button>
      </div>
    </article>
  );
}

function Field({
  label,
  value,
  count,
  max,
  kind,
}: {
  label: string;
  value: string;
  count: number;
  max: number;
  kind: 'Prompt' | 'Style';
}) {
  return (
    <div className="border-t border-[#1F1F2B] px-3.5 py-2.5">
      <div className="mb-1 flex justify-between text-xs">
        <span className="font-semibold text-[#8B8896]">{label}</span>
        <span
          className={count > max ? 'text-[#FF4D6A]' : 'text-[#8B8896]'}
          aria-label={counterLabel(kind, count, max)}
        >
          {count} / 1,000
        </span>
      </div>
      <p className="text-sm leading-5">{value}</p>
    </div>
  );
}

export async function persistSongHelperFormEdit(
  token: string,
  sessionId: string,
  input: { prompt: string; lyrics: string; artistId: string; title: string }
) {
  return saveSongHelperEdit(token, {
    sessionId,
    prompt: input.prompt,
    style: '',
    lyrics: input.lyrics,
    artistId: input.artistId,
    title: input.title,
  });
}

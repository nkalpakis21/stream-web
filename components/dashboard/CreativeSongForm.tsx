'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/components/providers/AuthProvider';
import { StreamstarAiIcon } from '@/components/branding/StreamstarAiIcon';
import { ArtistPickList } from '@/components/create/ArtistPickList';
import { SongFieldCard } from '@/components/create/SongFieldCard';
import { SoundWaveLoader } from '@/components/ui/SoundWaveLoader';
import { getFreshIdToken, userFacingApiError } from '@/lib/api/clientAuth';
import { SONG_LYRICS_MAX, SONG_PROMPT_MAX } from '@/lib/create/limits';
import { fitUserText, TRIM_NOTICE } from '@/lib/create/songRules';
import { postBeatFirst, postBeatRetry } from '@/lib/songs/beatFirstClient';
import { getSong } from '@/lib/services/songs';
import { getArtist, getUserArtists } from '@/lib/services/artists';
import { abandonFailedSongCreate, createSong } from '@/lib/services/songs';
import { createGeneration } from '@/lib/services/generations';
import { runSongCreateAttempt, SongCreateFailed } from '@/lib/songs/songCreate';
import type { AIArtistDocument } from '@/types/firestore';
import { useToast, ToastContainer } from '@/components/ui/toast';
import { rememberSongJob } from '@/components/songs/SongJobBar';
import { browseReturnHref } from '@/lib/create/browseReturn';
import { useSongHelperEnabled } from '@/hooks/useSongHelperEnabled';
import { SongHelperPanel, persistSongHelperFormEdit, type SongHelperFill } from '@/components/songHelper/SongHelperPanel';
import { SONG_HELPER_COPY } from '@/lib/songHelper/copy';
import { useSearchParams } from 'next/navigation';

export function SongCreateFailureNotice({
  onRetry,
  disabled,
}: {
  onRetry: () => void;
  disabled: boolean;
}) {
  return (
    <div role="alert" className="rounded-xl border border-[#FF4D6A]/40 bg-card px-4 py-3">
      <p
        className="text-sm font-medium"
        style={{ color: '#FF4D6A', fontFamily: 'var(--font-figtree), system-ui, sans-serif' }}
      >
        Generation failed. Try again.
      </p>
      <button
        type="button"
        onClick={onRetry}
        disabled={disabled}
        className="mt-3 inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl bg-[#E8E6F2] px-4 text-sm font-medium text-[#0A0A10] disabled:opacity-50"
      >
        Retry
      </button>
    </div>
  );
}

interface CreativeSongFormProps {
  preselectedArtistId?: string;
  onSuccess?: (songId: string) => void;
  /** Resume a beat on this song. Change the feel lands here. */
  beatSongId?: string;
  focusFeel?: boolean;
}

function trimmedLyrics(value: string): string {
  return fitUserText(value.trim(), SONG_LYRICS_MAX).text;
}

export function CreativeSongForm({
  preselectedArtistId,
  onSuccess,
  beatSongId,
}: CreativeSongFormProps) {
  const { user } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { enabled: songHelperEnabled } = useSongHelperEnabled();
  const helperRequested = searchParams.get('helper') === '1';
  const sourceSongId = searchParams.get('fromSong') || undefined;
  const [helperOpen, setHelperOpen] = useState(false);
  const [helperSessionId, setHelperSessionId] = useState<string | null>(null);
  const [helperVersionId, setHelperVersionId] = useState<string | null>(null);
  const [helperToken, setHelperToken] = useState<string | null>(null);
  const [formDirty, setFormDirty] = useState(false);
  const [highlight, setHighlight] = useState(false);
  const [loading, setLoading] = useState(false);
  const [generationFailed, setGenerationFailed] = useState(false);
  const submitLock = useRef(false);
  const idempotencyKeyRef = useRef<string | null>(null);
  const [artists, setArtists] = useState<AIArtistDocument[]>([]);
  const [loadingArtists, setLoadingArtists] = useState(true);
  const { toasts, showToast, dismissToast } = useToast();
  const [formData, setFormData] = useState({
    title: '',
    artistId: preselectedArtistId || '',
    prompt: '',
    provider: 'musicgpt',
  });
  const [lyrics, setLyrics] = useState('');
  const [trimNotice, setTrimNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!songHelperEnabled || !helperRequested) return;
    setHelperOpen(true);
  }, [songHelperEnabled, helperRequested]);

  useEffect(() => {
    if (!user || !helperOpen) return;
    void getFreshIdToken(user).then(setHelperToken).catch(() => setHelperToken(null));
  }, [user, helperOpen]);

  const loadArtists = useCallback(async () => {
    if (!user) return;
    try {
      let userArtists = await getUserArtists(user.uid);
      if (preselectedArtistId && !userArtists.some(artist => artist.id === preselectedArtistId)) {
        const created = await getArtist(preselectedArtistId);
        if (created && created.ownerId === user.uid && !created.deletedAt) {
          userArtists = [created, ...userArtists.filter(artist => artist.id !== created.id)];
        }
      }
      setArtists(userArtists);
      if (userArtists.length > 0) {
        const artistToSelect = preselectedArtistId 
          ? userArtists.find(a => a.id === preselectedArtistId) || userArtists[0]
          : userArtists[0];
        setFormData(prev => ({ ...prev, artistId: artistToSelect.id }));
      }
    } catch (error) {
      console.error('Failed to load artists:', error);
    } finally {
      setLoadingArtists(false);
    }
  }, [user, preselectedArtistId]);

  useEffect(() => {
    if (user) {
      loadArtists();
    }
  }, [user, loadArtists]);

  useEffect(() => {
    if (!user || !beatSongId) return;
    let cancelled = false;
    void getSong(beatSongId).then((song) => {
      if (cancelled || !song || song.ownerId !== user.uid) return;
      setFormData((prev) => ({
        ...prev,
        title: song.title || prev.title,
        artistId: song.artistId || prev.artistId,
        prompt: song.createPrompt || prev.prompt,
      }));
    });
    return () => {
      cancelled = true;
    };
    // Prefill once when the resume id arrives. Later edits stay local.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, beatSongId]);

  const submitSong = async () => {
    if (submitLock.current) return;
    if (!user) return;

    if (artists.length === 0) {
      showToast('Create an artist first', 'error');
      return;
    }

    const selectedArtist = artists.find(a => a.id === formData.artistId);
    if (!selectedArtist || selectedArtist.ownerId !== user.uid) {
      showToast('Please select a valid artist', 'error');
      return;
    }

    if (formData.prompt.length > SONG_PROMPT_MAX || formData.prompt.trim().length === 0) {
      showToast('Please enter a valid prompt (max 1,000 characters)', 'error');
      return;
    }

    const customLyrics = trimmedLyrics(lyrics);
    if (lyrics.trim().length > SONG_LYRICS_MAX) {
      showToast('Lyrics cannot exceed 5,000 characters', 'error');
      return;
    }

    setGenerationFailed(false);
    submitLock.current = true;
    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `k${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
    }
    const idempotencyKey = idempotencyKeyRef.current;
    setLoading(true);
    let activeVersionId = helperVersionId;
    try {
      if (helperSessionId && user) {
        const token = await getFreshIdToken(user);
        const saved = await persistSongHelperFormEdit(token, helperSessionId, {
          prompt: formData.prompt,
          lyrics: customLyrics,
          artistId: formData.artistId,
          title: formData.title,
        });
        activeVersionId = saved.version.id;
        setHelperVersionId(saved.version.id);
      }
      const created = await runSongCreateAttempt({
        createSong: async () => {
          const result = await createSong(user.uid, {
            artistId: formData.artistId,
            artistVersionId: selectedArtist.currentVersionId,
            title: formData.title,
            idempotencyKey,
            prompt: formData.prompt,
            ...(customLyrics ? { lyrics: customLyrics } : {}),
            ...(helperSessionId ? { songHelperSessionId: helperSessionId } : {}),
            ...(activeVersionId ? { songHelperVersionId: activeVersionId } : {}),
          });
          return { id: result.song.id, reused: result.reused };
        },
        createGeneration: async songId => {
          const { getArtistVersion } = await import('@/lib/services/artists');
          const artistVersion = await getArtistVersion(selectedArtist.currentVersionId);
          if (!artistVersion) {
            throw new Error('Artist version not found');
          }
          await createGeneration(songId, selectedArtist.currentVersionId, {
            prompt: {
              structured: {},
              freeText: formData.prompt,
            },
            parameters: {
              quality: 'medium',
            },
            provider: formData.provider,
            artistId: selectedArtist.id,
            artistContext: {
              styleDNA: artistVersion.styleDNA,
              lore: artistVersion.lore,
              vocalIdentity: artistVersion.vocalIdentity ?? selectedArtist.vocalIdentity ?? null,
            },
            ...(customLyrics ? { lyrics: customLyrics } : {}),
            ...(helperSessionId ? { songHelperSessionId: helperSessionId } : {}),
            ...(activeVersionId ? { songHelperVersionId: activeVersionId } : {}),
          });
          rememberSongJob({
            songId,
            title: formData.title,
            artistName: selectedArtist.name,
            stage: 'generating',
          });
        },
        abandon: songId =>
          abandonFailedSongCreate(songId, {
            prompt: formData.prompt,
            lyrics: customLyrics,
          }),
      });

      idempotencyKeyRef.current = null;
      setGenerationFailed(false);
      setFormData({
        title: '',
        artistId: artists[0]?.id || '',
        prompt: '',
        provider: 'musicgpt',
      });
      setLyrics('');

      onSuccess?.(created.id);
      router.push(browseReturnHref());
    } catch (error) {
      console.error('Failed to create song:', error);
      const failedCreate = error instanceof SongCreateFailed ? error : null;
      if (!failedCreate || !failedCreate.keepIdempotencyKey) {
        idempotencyKeyRef.current = null;
      }
      if (failedCreate?.stage === 'generation') {
        setGenerationFailed(true);
      } else {
        showToast('Failed to create song. Please try again.', 'error');
      }
    } finally {
      submitLock.current = false;
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void submitSong();
  };

  const hearBeatFirst = () => {
    if (!user || loading) return;
    if (!formData.artistId || !formData.title.trim() || !formData.prompt.trim()) {
      showToast('Add a title, artist, and prompt first.', 'error');
      return;
    }
    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `k${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
    }
    setLoading(true);
    void (async () => {
      try {
        const token = await getFreshIdToken(user);
        const result = beatSongId
          ? await postBeatRetry({
              token,
              songId: beatSongId,
              feel: [],
              energy: 'Steady',
            })
          : await postBeatFirst({
              token,
              artistId: formData.artistId,
              title: formData.title.trim(),
              prompt: formData.prompt.trim(),
              feel: [],
              energy: 'Steady',
              idempotencyKey: idempotencyKeyRef.current as string,
            });
        if (!result.ok) {
          showToast(userFacingApiError(undefined, result.error, "Couldn't make a beat."), 'error');
          return;
        }
        const songId = beatSongId || (typeof result.data.songId === 'string' ? result.data.songId : '');
        if (!songId) {
          showToast("Couldn't make a beat.", 'error');
          return;
        }
        onSuccess?.(songId);
        router.push(`/songs/${songId}`);
      } catch (error) {
        showToast(userFacingApiError(undefined, error, "Couldn't make a beat."), 'error');
      } finally {
        setLoading(false);
      }
    })();
  };

  if (loadingArtists) {
    return (
      <div className="py-12 text-center">
        <div className="inline-block w-6 h-6 border-3 border-accent border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (artists.length === 0) {
    return (
      <div className="py-8">
        <p className="text-muted-foreground mb-4">Create an artist first, then generate a song.</p>
        <button
          type="button"
          onClick={() => router.push('/create?step=artist')}
          className="text-primary hover:opacity-80 transition-opacity font-medium"
        >
          Create an artist →
        </button>
      </div>
    );
  }

  const selectedArtist = artists.find(artist => artist.id === formData.artistId) ?? artists[0];

  const applyHelperFill = (fill: SongHelperFill) => {
    setFormData(prev => ({
      ...prev,
      artistId: fill.artistId || prev.artistId,
      title: fill.title || prev.title,
      prompt: fill.prompt,
    }));
    setLyrics(fill.lyrics);
    setHelperSessionId(fill.sessionId);
    setHelperVersionId(fill.versionId);
    setFormDirty(false);
    setHighlight(true);
    window.setTimeout(() => setHighlight(false), 1460);
  };

  return (
    <div className={helperOpen ? 'lg:flex lg:items-start lg:gap-6' : undefined}>
      <div className={`mx-auto w-full max-w-[720px] ${helperOpen ? 'lg:mr-[424px]' : ''}`}>
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      <form onSubmit={handleSubmit} className="space-y-4">
          {songHelperEnabled ? (
            <button
              type="button"
              aria-label={SONG_HELPER_COPY.entry}
              onClick={() => setHelperOpen(true)}
              className="flex w-full cursor-pointer flex-col items-center rounded-[20px] border border-[#6D5CFF]/45 bg-[#6D5CFF]/15 px-5 py-5 text-center hover:bg-[#6D5CFF]/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6D5CFF]"
            >
              <span className="inline-flex h-16 w-16 items-center justify-center rounded-full bg-[#6D5CFF]/30 shadow-[0_0_24px_rgba(109,92,255,0.45)]">
                <StreamstarAiIcon size={36} />
              </span>
              <span className="mt-3 text-lg font-semibold text-white">{SONG_HELPER_COPY.entry}</span>
              <span className="mt-1.5 max-w-[28ch] text-[13px] leading-[18px] text-[#8B8896]">
                Describe your idea and AI drafts the prompt, style and lyrics
              </span>
              <span className="mt-3 inline-flex min-h-9 items-center rounded-full bg-[#6D5CFF]/30 px-3.5 text-[13px] font-semibold text-white">
                {SONG_HELPER_COPY.openProducer}
              </span>
            </button>
          ) : null}

          <div>
            <p className="mb-2 block text-sm font-semibold text-white">Artist</p>
            <ArtistPickList
              artists={artists.map(artist => ({
                id: artist.id,
                name: artist.name,
                avatarURL: artist.avatarURL,
              }))}
              selectedId={formData.artistId}
              onSelect={artistId => setFormData({ ...formData, artistId })}
              disabled={loading}
            />
          </div>

          <SongFieldCard label="Title" count={formData.title.length} max={300} highlighted={highlight}>
            <label htmlFor="title" className="sr-only">
              Title
            </label>
            <input
              id="title"
              type="text"
              required
              value={formData.title}
              onChange={e => setFormData({ ...formData, title: e.target.value })}
              placeholder="Midnight Dreams"
              className="h-12 w-full bg-transparent text-[#F5F4F8] placeholder:text-[#8B8896] focus:outline-none"
            />
          </SongFieldCard>

          <SongFieldCard
            label="Prompt"
            count={formData.prompt.length}
            max={SONG_PROMPT_MAX}
            highlighted={highlight}
            chips={(selectedArtist?.styleDNA?.moods ?? []).filter(Boolean)}
            onChip={chip => {
              const next = formData.prompt.trim() ? `${formData.prompt.trim()} ${chip}` : chip;
              const fitted = fitUserText(next, SONG_PROMPT_MAX);
              setFormData({ ...formData, prompt: fitted.text });
              setFormDirty(true);
            }}
            editor={
              <textarea
                aria-label="Prompt editor"
                rows={12}
                value={formData.prompt}
                onChange={e => {
                  const fitted = fitUserText(e.target.value, SONG_PROMPT_MAX);
                  setFormData({ ...formData, prompt: fitted.text });
                  setFormDirty(true);
                }}
                className="min-h-[280px] w-full resize-none bg-transparent text-[#F5F4F8] placeholder:text-[#8B8896] focus:outline-none"
              />
            }
          >
            <label htmlFor="prompt" className="sr-only">
              Prompt
            </label>
            <textarea
              id="prompt"
              required
              rows={4}
              value={formData.prompt}
              onChange={e => {
                const fitted = fitUserText(e.target.value, SONG_PROMPT_MAX);
                setFormData({ ...formData, prompt: fitted.text });
                setTrimNotice(fitted.trimmed ? TRIM_NOTICE.prompt : null);
                setFormDirty(true);
              }}
              placeholder="Vibe and story of the song"
              className="w-full resize-none bg-transparent py-1 text-[#F5F4F8] placeholder:text-[#8B8896] focus:outline-none"
            />
          </SongFieldCard>

          <SongFieldCard
            label="Lyrics"
            count={lyrics.length}
            max={SONG_LYRICS_MAX}
            highlighted={highlight}
            editor={
              <textarea
                aria-label="Lyrics editor"
                rows={12}
                value={lyrics}
                onChange={event => {
                  const fitted = fitUserText(event.target.value, SONG_LYRICS_MAX);
                  setLyrics(fitted.text);
                  setFormDirty(true);
                }}
                className="min-h-[280px] w-full resize-none bg-transparent text-[#F5F4F8] placeholder:text-[#8B8896] focus:outline-none"
              />
            }
          >
            <label htmlFor="lyrics" className="sr-only">
              Lyrics
            </label>
            <textarea
              id="lyrics"
              rows={5}
              value={lyrics}
              disabled={loading}
              onChange={event => {
                const fitted = fitUserText(event.target.value, SONG_LYRICS_MAX);
                setLyrics(fitted.text);
                setTrimNotice(fitted.trimmed ? TRIM_NOTICE.lyrics : null);
                setFormDirty(true);
              }}
              placeholder="Optional. Leave blank and the artist writes the lyrics."
              className="w-full resize-none bg-transparent py-1 text-[#F5F4F8] placeholder:text-[#8B8896] focus:outline-none"
            />
          </SongFieldCard>

          {trimNotice ? (
            <p role="status" className="text-xs text-[#8B8896]">
              {trimNotice}
            </p>
          ) : null}

          {generationFailed ? (
            <SongCreateFailureNotice onRetry={() => { void submitSong(); }} disabled={loading} />
          ) : null}

          <div>
            <button
              type="submit"
              aria-busy={loading}
              disabled={loading || formData.prompt.length > SONG_PROMPT_MAX || formData.prompt.trim().length === 0 || lyrics.length > SONG_LYRICS_MAX}
              className="group flex h-14 w-full cursor-pointer items-center justify-center gap-2 rounded-full border border-white/15 bg-[#E8E6F2]/90 px-6 text-base font-semibold text-[#0A0A10] shadow-[inset_0_1px_0_rgba(255,255,255,0.35)] backdrop-blur-md hover:bg-[#E8E6F2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6D5CFF] disabled:cursor-not-allowed"
            >
              <StreamstarAiIcon size={18} className="shrink-0" />
              {loading ? (
                <span className="flex items-center justify-center gap-2 opacity-70">
                  <SoundWaveLoader size="sm" />
                  Generating...
                </span>
              ) : (
                <span className="group-disabled:opacity-70">Generate song</span>
              )}
            </button>
          </div>
      </form>
      </div>
      {songHelperEnabled && helperOpen && selectedArtist ? (
        <SongHelperPanel
          open={helperOpen}
          token={helperToken}
          artistId={selectedArtist.id}
          artistName={selectedArtist.name}
          artistAvatar={selectedArtist.avatarURL}
          sourceSongId={sourceSongId}
          sourceSongTitle={searchParams.get('fromTitle') || undefined}
          formDirty={formDirty}
          onClose={() => setHelperOpen(false)}
          onUse={applyHelperFill}
        />
      ) : null}
    </div>
  );
}



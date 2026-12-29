'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/components/providers/AuthProvider';
import { Sparkles } from 'lucide-react';
import { ArtistPickList } from '@/components/create/ArtistPickList';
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
    try {
      const created = await runSongCreateAttempt({
        createSong: async () => {
          const result = await createSong(user.uid, {
            artistId: formData.artistId,
            artistVersionId: selectedArtist.currentVersionId,
            title: formData.title,
            idempotencyKey,
            prompt: formData.prompt,
            ...(customLyrics ? { lyrics: customLyrics } : {}),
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

  return (
    <div>
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <p className="mb-1.5 block text-sm font-medium text-foreground">Artist</p>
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

          <div>
            <label htmlFor="title" className="mb-1.5 block text-sm font-medium text-foreground">
              Title
            </label>
            <input
              id="title"
              type="text"
              required
              value={formData.title}
              onChange={e => setFormData({ ...formData, title: e.target.value })}
              placeholder="Midnight Dreams"
              className="h-12 w-full rounded-[12px] border border-white/10 bg-[#14141C] px-4 text-[#F5F4F8] placeholder:text-[#8B8896] focus:outline-none focus:ring-2 focus:ring-[#E8E6F2]"
            />
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label htmlFor="prompt" className="block text-sm font-medium text-foreground">
                Prompt
              </label>
              <span
                className={`text-xs font-medium transition-colors ${
                  formData.prompt.length > SONG_PROMPT_MAX
                    ? 'text-red-500'
                    : formData.prompt.length > SONG_PROMPT_MAX - 100
                    ? 'text-yellow-500'
                    : 'text-muted-foreground'
                }`}
              >
                {formData.prompt.length} / {SONG_PROMPT_MAX}
              </span>
            </div>
            <textarea
              id="prompt"
              required
              rows={3}
              value={formData.prompt}
              onChange={e => {
                const fitted = fitUserText(e.target.value, SONG_PROMPT_MAX);
                setFormData({ ...formData, prompt: fitted.text });
                setTrimNotice(fitted.trimmed ? TRIM_NOTICE.prompt : null);
              }}
              placeholder="Vibe and story of the song"
              className={`w-full resize-none rounded-[12px] border bg-[#14141C] px-4 py-2.5 text-[#F5F4F8] placeholder:text-[#8B8896] focus:outline-none focus:ring-2 focus:ring-[#E8E6F2] ${
                formData.prompt.length > SONG_PROMPT_MAX
                  ? 'border-red-500 focus:ring-red-500'
                  : formData.prompt.length > SONG_PROMPT_MAX - 100
                  ? 'border-yellow-500 focus:ring-yellow-500'
                  : 'border-border'
              }`}
            />
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label htmlFor="lyrics" className="block text-sm font-medium text-foreground">
                Lyrics <span className="font-normal text-[#8B8896]">Optional</span>
              </label>
              <span className="text-xs font-medium text-muted-foreground">
                {lyrics.length} / {SONG_LYRICS_MAX}
              </span>
            </div>
            <textarea
              id="lyrics"
              rows={4}
              value={lyrics}
              disabled={loading}
              onChange={event => {
                const fitted = fitUserText(event.target.value, SONG_LYRICS_MAX);
                setLyrics(fitted.text);
                setTrimNotice(fitted.trimmed ? TRIM_NOTICE.lyrics : null);
              }}
              placeholder="Optional. Leave blank and the artist writes the lyrics."
              className="w-full resize-none rounded-[12px] border border-white/10 bg-[#14141C] px-4 py-2.5 text-[#F5F4F8] placeholder:text-[#8B8896] focus:outline-none focus:ring-2 focus:ring-[#E8E6F2]"
            />
          </div>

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
              className="group flex h-[52px] w-full items-center justify-center gap-2 rounded-[12px] bg-[#E8E6F2] px-6 text-base font-semibold text-[#0A0A10] hover:opacity-90 disabled:cursor-not-allowed"
            >
              <Sparkles className="h-[18px] w-[18px] shrink-0 text-logo" aria-hidden />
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
  );
}



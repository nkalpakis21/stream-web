'use client';

import { useState } from 'react';
import { useAuth } from '@/components/providers/AuthProvider';
import { getFreshIdToken } from '@/lib/api/clientAuth';
import { rememberSongJob } from '@/components/songs/SongJobBar';
import { VocalStyleFields, emptyVocalStyle, type VocalStyleValue } from '@/components/create/VocalStyleFields';
import { composeVocalStyle } from '@/lib/create/vocalStyle';

export function SongEditPanel({
  songId,
  songTitle,
  artistName,
}: {
  songId: string;
  songTitle: string;
  artistName?: string | null;
}) {
  const { user } = useAuth();
  const [mode, setMode] = useState<'inpaint' | 'remix' | 'voice' | null>(null);
  const [start, setStart] = useState('0');
  const [end, setEnd] = useState('15');
  const [prompt, setPrompt] = useState('');
  const [section, setSection] = useState('');
  const [voice, setVoice] = useState<VocalStyleValue>(emptyVocalStyle());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      if (!user) {
        setError('Sign in to edit this song.');
        return;
      }
      const token = await getFreshIdToken(user);
      const path =
        mode === 'inpaint'
          ? `/api/songs/${songId}/inpaint`
          : mode === 'remix'
            ? `/api/songs/${songId}/remix`
            : `/api/songs/${songId}/voice`;
      const composed = composeVocalStyle(voice);
      const body =
        mode === 'inpaint'
          ? {
              replaceStartAt: Number(start),
              replaceEndAt: Number(end),
              prompt,
              lyricsSectionToReplace: section,
            }
          : mode === 'remix'
            ? { prompt }
            : {
                vocalStyle: composed.styleText || voice.description,
                gender: voice.gender,
                register: voice.register,
                delivery: voice.delivery,
              };
      const response = await fetch(path, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const payload = (await response.json().catch(() => ({}))) as { error?: string; etaSeconds?: number | null };
      if (!response.ok) {
        setError(payload.error || "Couldn't start that edit.");
        return;
      }
      rememberSongJob({
        songId,
        title: songTitle,
        artistName: artistName ?? '',
        stage: mode === 'inpaint' ? 'inpainting' : mode === 'remix' ? 'remixing' : 'changing_voice',
        etaSeconds: payload.etaSeconds ?? null,
      });
      setMode(null);
    } catch {
      setError("Couldn't start that edit.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-2" data-song-edit>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="min-h-11 rounded-[12px] border border-white/15 px-3 text-sm" onClick={() => setMode('inpaint')}>
          Fix a section
        </button>
        <button type="button" className="min-h-11 rounded-[12px] border border-white/15 px-3 text-sm" onClick={() => setMode('remix')}>
          Remix
        </button>
        <button type="button" className="min-h-11 rounded-[12px] border border-white/15 px-3 text-sm" onClick={() => setMode('voice')}>
          Change voice
        </button>
      </div>
      {mode ? (
        <div className="rounded-[12px] border border-white/10 bg-[#14141C] p-3">
          {mode === 'inpaint' ? (
            <div className="grid grid-cols-2 gap-2">
              <label className="text-xs text-[#8B8896]">
                Start (sec)
                <input value={start} onChange={event => setStart(event.target.value)} className="mt-1 h-10 w-full rounded-[10px] bg-[#0A0A10] px-2 text-sm" />
              </label>
              <label className="text-xs text-[#8B8896]">
                End (sec)
                <input value={end} onChange={event => setEnd(event.target.value)} className="mt-1 h-10 w-full rounded-[10px] bg-[#0A0A10] px-2 text-sm" />
              </label>
              <textarea
                value={section}
                onChange={event => setSection(event.target.value)}
                placeholder="Lyrics in this section"
                className="col-span-2 min-h-16 rounded-[10px] bg-[#0A0A10] px-2 py-2 text-sm"
              />
            </div>
          ) : null}
          {mode === 'voice' ? <VocalStyleFields value={voice} onChange={setVoice} disabled={busy} /> : null}
          {mode !== 'voice' ? (
            <textarea
              value={prompt}
              onChange={event => setPrompt(event.target.value)}
              placeholder={mode === 'remix' ? 'New genre, vibe, or mood' : 'What should change'}
              className="mt-2 min-h-16 w-full rounded-[10px] bg-[#0A0A10] px-2 py-2 text-sm"
            />
          ) : null}
          {error ? <p className="mt-2 text-sm text-[#FF4D6A]">{error}</p> : null}
          <button
            type="button"
            disabled={busy}
            onClick={() => void submit()}
            className="mt-3 min-h-11 rounded-[12px] bg-[#E8E6F2] px-4 text-sm font-semibold text-[#0A0A10] disabled:opacity-40"
          >
            {busy ? 'Starting…' : 'Apply'}
          </button>
        </div>
      ) : null}
    </div>
  );
}

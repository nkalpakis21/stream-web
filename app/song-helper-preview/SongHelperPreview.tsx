'use client';

import { useState } from 'react';
import { SongHelperPanel, type SongHelperFill } from '@/components/songHelper/SongHelperPanel';

const PREVIEW = {
  session: {
    id: 'preview-session',
    artistId: 'preview',
    currentVersionId: 'v1',
    currentVersionNumber: 1,
    sourceSongId: null,
    sourceSongTitle: null,
  },
  messages: [
    {
      id: 'm1',
      role: 'helper' as const,
      text: "Here's a song proposal. Change anything, or tap Use this to put it in the form.",
      versionId: 'v1',
    },
  ],
  versions: [
    {
      id: 'v1',
      number: 1,
      prompt: 'A slow late-night drive out of the city, windows down, last look back.',
      style: 'Warm, breathy vocal. Sparse piano, brushed drums, late-night R&B.',
      lyrics: '[Verse]\nHeadlights on the empty lane\n[Chorus]\nLate light, I am still driving',
      artistId: 'preview',
      artistName: 'Nova Hale',
      title: 'Late Light',
      edited: false,
      shortened: false,
      used: false,
    },
  ],
};

export function SongHelperPreview() {
  const [prompt, setPrompt] = useState('Vibe and story of the song');
  const [lyrics, setLyrics] = useState('');
  const [filled, setFilled] = useState(false);

  function onUse(fill: SongHelperFill) {
    setPrompt(fill.prompt);
    setLyrics(fill.lyrics);
    setFilled(true);
  }

  return (
    <div className="min-h-screen bg-[#0A0A10] px-6 py-8 text-[#F5F4F8] lg:pr-[448px]">
      <p className="text-xs font-medium uppercase tracking-[0.08em] text-logo">Studio</p>
      <h1 className="mt-1 font-playfair text-[30px] font-semibold">New song</h1>
      <p className="mt-2 max-w-[680px] text-sm text-[#8B8896]">
        Pick an artist, add a title and a prompt. Lyrics are optional.
      </p>
      <div className="mt-6 max-w-[680px] space-y-4">
        <div className="rounded-xl border border-white/10 bg-[#14141C] px-4 py-3">Nova Hale</div>
        <div className="flex h-12 items-center rounded-xl border border-white/10 bg-[#14141C] px-4 text-[#8B8896]">
          Midnight Dreams
        </div>
        <div className="flex items-center justify-between text-sm">
          <span>Prompt</span>
          <span className="font-semibold">Help me write it</span>
          <span className="text-xs text-[#8B8896]">{filled ? prompt.length : 0} / 1,000</span>
        </div>
        <div className={`min-h-[72px] rounded-xl border border-[#2A2A38] bg-[#14141C] px-4 py-2.5 ${filled ? 'song-helper-highlight text-[#F5F4F8]' : 'text-[#8B8896]'}`}>
          {prompt}
        </div>
        {lyrics ? (
          <div className="rounded-xl border border-[#2A2A38] bg-[#14141C] px-4 py-2.5 text-sm whitespace-pre-wrap">{lyrics}</div>
        ) : null}
        <button
          type="submit"
          className="flex h-[52px] w-full items-center justify-center rounded-xl bg-[#E8E6F2] text-base font-semibold text-[#0A0A10]"
        >
          Generate song
        </button>
      </div>
      <SongHelperPanel
        open
        token="preview"
        artistId="preview"
        artistName="Nova Hale"
        formDirty={false}
        preview={PREVIEW}
        onClose={() => undefined}
        onUse={onUse}
      />
    </div>
  );
}

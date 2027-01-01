'use client';

import { useState } from 'react';
import { Sparkles } from 'lucide-react';
import { ArtistPickList } from '@/components/create/ArtistPickList';
import { SongFieldCard } from '@/components/create/SongFieldCard';
import { SongHelperPanel, type SongHelperFill } from '@/components/songHelper/SongHelperPanel';
import { SONG_HELPER_COPY } from '@/lib/songHelper/copy';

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
  const [artistId, setArtistId] = useState('preview');
  const [title, setTitle] = useState('Midnight Dreams');
  const [prompt, setPrompt] = useState('');
  const [lyrics, setLyrics] = useState('');
  const [filled, setFilled] = useState(false);
  const [helperOpen, setHelperOpen] = useState(true);

  function onUse(fill: SongHelperFill) {
    setPrompt(fill.prompt);
    setLyrics(fill.lyrics);
    setFilled(true);
  }

  return (
    <div className="min-h-screen bg-[#0A0A10] px-6 py-8 text-[#F5F4F8] lg:pr-[448px]">
      <div className="mx-auto w-full max-w-[720px] space-y-4">
        <p className="text-xs font-medium uppercase tracking-[0.08em] text-logo">Studio</p>
        <h1 className="font-playfair text-[30px] font-semibold">New song</h1>
        <button
          type="button"
          aria-label={SONG_HELPER_COPY.entry}
          onClick={() => setHelperOpen(true)}
          className="flex min-h-[72px] w-full cursor-pointer items-center gap-3 rounded-[20px] border border-[#6D5CFF]/50 bg-[#6D5CFF]/15 px-4 py-3 text-left"
        >
          <span className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-[#6D5CFF]/30">
            <Sparkles className="h-5 w-5 text-[#6D5CFF]" aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-base font-semibold text-white">{SONG_HELPER_COPY.entry}</span>
            <span className="mt-0.5 block text-[13px] leading-[18px] text-[#8B8896]">
              Describe your idea and AI drafts the prompt, style and lyrics
            </span>
          </span>
        </button>
        <ArtistPickList
          artists={[
            { id: 'preview', name: 'Nova Hale' },
            { id: 'lux', name: 'Lux Vale' },
            { id: 'rio', name: 'Rio Chen' },
          ]}
          selectedId={artistId}
          onSelect={setArtistId}
        />
        <SongFieldCard label="Title" count={title.length} max={300} highlighted={filled}>
          <input
            value={title}
            onChange={event => setTitle(event.target.value)}
            className="h-12 w-full bg-transparent text-[#F5F4F8] focus:outline-none"
          />
        </SongFieldCard>
        <SongFieldCard label="Prompt" count={prompt.length} max={1000} highlighted={filled} chips={['Dreamy', 'Late night']}>
          <textarea
            rows={4}
            value={prompt}
            onChange={event => setPrompt(event.target.value)}
            placeholder="Vibe and story of the song"
            className="w-full resize-none bg-transparent text-[#F5F4F8] placeholder:text-[#8B8896] focus:outline-none"
          />
        </SongFieldCard>
        <SongFieldCard label="Lyrics" count={lyrics.length} max={5000} highlighted={filled}>
          <textarea
            rows={4}
            value={lyrics}
            onChange={event => setLyrics(event.target.value)}
            placeholder="Optional. Leave blank and the artist writes the lyrics."
            className="w-full resize-none bg-transparent text-[#F5F4F8] placeholder:text-[#8B8896] focus:outline-none"
          />
        </SongFieldCard>
        <button
          type="submit"
          className="flex h-14 w-full items-center justify-center rounded-full bg-[#E8E6F2] text-base font-semibold text-[#0A0A10]"
        >
          Generate song
        </button>
      </div>
      {helperOpen ? (
        <SongHelperPanel
          open
          token="preview"
          artistId="preview"
          artistName="Nova Hale"
          formDirty={false}
          preview={PREVIEW}
          onClose={() => setHelperOpen(false)}
          onUse={onUse}
        />
      ) : null}
    </div>
  );
}

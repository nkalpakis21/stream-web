'use client';

import { useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { CreateFlowView } from '@/components/create/CreateFlowView';
import { PageHeader } from '@/components/navigation/PageHeader';
import { StreamstarAiIcon } from '@/components/branding/StreamstarAiIcon';
import { StudioCreateHeader } from '@/components/create/StudioCreateHeader';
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
  const searchParams = useSearchParams();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const view = searchParams.get('view');

  if (view === 'icons') {
    return (
      <div className="flex min-h-screen items-center gap-8 bg-[#0A0A10] px-8 py-10 text-[#F5F4F8]">
        {[14, 24, 40, 64].map(size => (
          <div key={size} className="flex flex-col items-center gap-2">
            <StreamstarAiIcon size={size} />
            <span className="text-xs text-[#8B8896]">{size}px</span>
          </div>
        ))}
      </div>
    );
  }

  if (view === 'artist') {
    return (
      <div className="min-h-screen bg-[#0A0A10] text-[#F5F4F8]">
        <PageHeader title="Studio" />
        <CreateFlowView
          name=""
          onNameChange={() => undefined}
          nameError={null}
          lookPrompt=""
          onLookPromptChange={() => undefined}
          faceUrl={null}
          framingSrc={null}
          onPickFile={() => undefined}
          onUsePhoto={() => undefined}
          onCancelFrame={() => undefined}
          onGenerate={() => undefined}
          generating={false}
          uploading={false}
          looks={[]}
          onSkip={() => undefined}
          faceError={null}
          coin={null}
          coinError={null}
          submitError={null}
          canSubmit={false}
          submitting={false}
          onSubmit={() => undefined}
          fileInputRef={fileInputRef}
        />
      </div>
    );
  }

  function onUse(fill: SongHelperFill) {
    setPrompt(fill.prompt);
    setLyrics(fill.lyrics);
    setFilled(true);
  }

  return (
    <div className="min-h-screen bg-[#0A0A10] px-6 py-8 text-[#F5F4F8] lg:pr-[448px]">
      <div className="mx-auto w-full max-w-[720px] space-y-4">
        <StudioCreateHeader title="New song" />
        <button
          type="button"
          aria-label={SONG_HELPER_COPY.entry}
          onClick={() => setHelperOpen(true)}
          className="flex w-full cursor-pointer flex-col items-center rounded-[20px] border border-[#6D5CFF]/45 bg-[#6D5CFF]/15 px-5 py-5 text-center"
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

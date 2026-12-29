'use client';

import { SongHelperPanel } from '@/components/songHelper/SongHelperPanel';

export function SongHelperPreview() {
  return (
    <div className="min-h-screen bg-[#0A0A10] px-6 py-8 text-[#F5F4F8]">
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
          <span className="text-xs text-[#8B8896]">0 / 1,000</span>
        </div>
        <div className="min-h-[72px] rounded-xl border border-[#2A2A38] bg-[#14141C] px-4 py-2.5 text-[#8B8896]">
          Vibe and story of the song
        </div>
        <button
          type="submit"
          className="flex h-[52px] w-full items-center justify-center rounded-xl bg-[#E8E6F2] text-base font-semibold text-[#0A0A10]"
        >
          Generate song
        </button>
      </div>
      <SongHelperPanel
        open
        token={null}
        artistId="preview"
        artistName="Nova Hale"
        formDirty={false}
        onClose={() => undefined}
        onUse={() => undefined}
      />
    </div>
  );
}

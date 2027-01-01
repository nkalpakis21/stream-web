'use client';

import { useRef } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { getInitials } from '@/lib/utils/avatar';

export type ArtistPick = {
  id: string;
  name: string;
  avatarURL?: string | null;
};

/** Horizontal artist faces for song create. Keyboard arrows move the selection. */
export function ArtistPickList({
  artists,
  selectedId,
  onSelect,
  disabled = false,
}: {
  artists: readonly ArtistPick[];
  selectedId: string;
  onSelect: (id: string) => void;
  disabled?: boolean;
}) {
  const scroller = useRef<HTMLDivElement>(null);

  function move(delta: number) {
    if (!artists.length) return;
    const index = Math.max(0, artists.findIndex(artist => artist.id === selectedId));
    const next = artists[(index + delta + artists.length) % artists.length];
    if (next) onSelect(next.id);
  }

  function scrollBy(delta: number) {
    scroller.current?.scrollBy({ left: delta, behavior: 'smooth' });
  }

  return (
    <div className="relative">
      <button
        type="button"
        aria-label="Scroll artists left"
        onClick={() => scrollBy(-180)}
        className="absolute left-0 top-6 z-10 hidden h-11 w-11 cursor-pointer items-center justify-center rounded-full border border-white/10 bg-[#14141C] text-[#F5F4F8] hover:border-[#6D5CFF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6D5CFF] md:inline-flex"
      >
        <ChevronLeft className="h-5 w-5" aria-hidden />
      </button>
      <div
        ref={scroller}
        role="radiogroup"
        aria-label="Artist"
        data-artist-picker
        className="flex gap-4 overflow-x-auto px-1 py-1 md:px-12"
        onKeyDown={event => {
          if (disabled) return;
          if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
            event.preventDefault();
            move(1);
          } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
            event.preventDefault();
            move(-1);
          }
        }}
      >
        {artists.map(artist => {
          const selected = artist.id === selectedId;
          const face = artist.avatarURL?.trim() || '';
          return (
            <button
              key={artist.id}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-selected={selected}
              data-artist-id={artist.id}
              disabled={disabled}
              tabIndex={selected ? 0 : -1}
              onClick={() => onSelect(artist.id)}
              className={`flex w-[76px] shrink-0 cursor-pointer flex-col items-center gap-1.5 rounded-xl px-1 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6D5CFF] disabled:cursor-not-allowed ${
                selected ? '' : 'opacity-55 hover:opacity-90'
              }`}
            >
              <span
                className={`flex h-16 w-16 items-center justify-center overflow-hidden rounded-full bg-[#1C1C28] text-sm font-semibold text-[#E8E6F2] ${
                  selected ? 'ring-2 ring-[#6D5CFF] shadow-[0_0_16px_rgba(109,92,255,0.55)]' : ''
                }`}
              >
                {face ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={face} alt="" className="h-full w-full object-cover" />
                ) : (
                  getInitials(artist.name)
                )}
              </span>
              <span className={`w-full truncate text-center text-[13px] font-semibold ${selected ? 'text-white' : 'text-[#8B8896]'}`}>
                {artist.name}
              </span>
            </button>
          );
        })}
      </div>
      <button
        type="button"
        aria-label="Scroll artists right"
        onClick={() => scrollBy(180)}
        className="absolute right-0 top-6 z-10 hidden h-11 w-11 cursor-pointer items-center justify-center rounded-full border border-white/10 bg-[#14141C] text-[#F5F4F8] hover:border-[#6D5CFF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6D5CFF] md:inline-flex"
      >
        <ChevronRight className="h-5 w-5" aria-hidden />
      </button>
    </div>
  );
}

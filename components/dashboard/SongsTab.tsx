'use client';

import { useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { SongCard } from '@/components/songs/SongCard';
import { CreateSongCard } from '@/components/dashboard/CreateSongCard';
import { CreativeSongForm } from '@/components/dashboard/CreativeSongForm';
import type { SongDocument } from '@/types/firestore';
import type { ArtistCardDisplay } from '@/lib/artists/cardDisplay';

interface SongsTabProps {
  songs: SongDocument[];
  songArtistMap: Map<string, string>;
  artistDisplays?: Map<string, ArtistCardDisplay>;
  preselectedArtistId?: string;
  onSongCreated?: () => void;
}

export function SongsTab({
  songs,
  songArtistMap,
  artistDisplays,
  preselectedArtistId,
  onSongCreated,
}: SongsTabProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const beatSongId = searchParams.get('beatSong') || undefined;
  const focusFeel = searchParams.get('focus') === 'feel';
  const [showForm, setShowForm] = useState(
    Boolean(preselectedArtistId) || searchParams.get('new') === '1' || Boolean(beatSongId)
  );

  return (
    <div className={showForm ? 'mx-auto w-full max-w-[680px] px-0 sm:px-2' : 'space-y-8'}>
      {showForm ? (
        <div className="mb-6">
          <p className="text-xs font-medium uppercase tracking-[0.08em] text-logo">Studio</p>
          <h2 className="mt-1 font-playfair text-[27px] font-semibold tracking-tight text-[#F5F4F8] sm:text-[30px]">
            New song
          </h2>
          <p className="mt-2 text-sm leading-5 text-[#8B8896]">
            Pick an artist, add a title and a prompt. Lyrics are optional.
          </p>
        </div>
      ) : (
        <div>
          <h2 className="text-[21px] leading-7 sm:text-2xl font-bold tracking-tight mb-2">Generate song</h2>
          <p className="text-muted-foreground">
            Pick an artist, add a title and prompt. The result is the player.
          </p>
        </div>
      )}

      {showForm && (
        <div className="animate-in fade-in slide-in-from-top-4 duration-300">
          <CreativeSongForm
            preselectedArtistId={preselectedArtistId}
            beatSongId={beatSongId}
            focusFeel={focusFeel}
            onSuccess={() => onSongCreated?.()}
          />
        </div>
      )}

      {!showForm && (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
          <CreateSongCard
            onClick={() => {
              setShowForm(true);
              router.replace('/dashboard?tab=songs&new=1');
            }}
          />
          {songs.map(song => (
            <SongCard
              key={song.id}
              song={song}
              artistName={songArtistMap.get(song.id)}
              artist={artistDisplays?.get(song.artistId) ?? null}
              ownerCatalog
            />
          ))}
        </div>
      )}

      {songs.length === 0 && !showForm && (
        <div className="text-center py-16 bg-card/60 rounded-xl border border-white/10">
          <div className="max-w-md mx-auto">
            <h3 className="text-xl font-semibold mb-2">No songs yet</h3>
            <p className="text-muted-foreground">
              Generate one track with an artist you own.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

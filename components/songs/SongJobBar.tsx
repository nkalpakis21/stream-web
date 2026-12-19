'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase/config';
import { getSongPath } from '@/lib/firebase/collections';
import { songEditStageLabel, readSongEdit } from '@/lib/songs/songEdit';

const JOB_KEY = 'stream.songJob.v2';

export type SongJobMemory = {
  songId: string;
  title: string;
  artistName: string;
  stage: 'generating' | 'inpainting' | 'remixing' | 'changing_voice';
  etaSeconds?: number | null;
};

export function rememberSongJob(job: SongJobMemory): void {
  try {
    localStorage.setItem(JOB_KEY, JSON.stringify(job));
    window.dispatchEvent(new Event('stream-song-job'));
  } catch {
    // Private mode can block storage. The bar is optional.
  }
}

function readJob(): SongJobMemory | null {
  try {
    const raw = localStorage.getItem(JOB_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SongJobMemory;
    if (!parsed?.songId) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function SongJobBar() {
  const [job, setJob] = useState<SongJobMemory | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const sync = () => setJob(readJob());
    sync();
    window.addEventListener('stream-song-job', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('stream-song-job', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  useEffect(() => {
    if (!job?.songId) return;
    setReady(false);
    const unsub = onSnapshot(doc(db, getSongPath(job.songId)), snap => {
      if (!snap.exists()) return;
      const data = snap.data() as {
        audioReady?: boolean;
        title?: string;
        songEdit?: unknown;
        generationEtaSeconds?: number | null;
        generationStatus?: string | null;
      };
      const edit = readSongEdit(data.songEdit);
      if (data.generationStatus === 'failed' && !edit) {
        localStorage.removeItem(JOB_KEY);
        setJob(null);
        return;
      }
      if (data.audioReady === true && !edit) {
        setReady(true);
        return;
      }
      setJob(current =>
        current
          ? {
              ...current,
              title: data.title || current.title,
              stage: edit?.stage ?? 'generating',
              etaSeconds: edit?.etaSeconds ?? data.generationEtaSeconds ?? current.etaSeconds ?? null,
            }
          : current
      );
    });
    return () => unsub();
  }, [job?.songId]);

  if (!job) return null;
  const label = ready ? 'Ready' : songEditStageLabel(job.stage);
  const eta =
    !ready && typeof job.etaSeconds === 'number' && job.etaSeconds > 0
      ? ` · about ${Math.max(1, Math.round(job.etaSeconds / 60))} min`
      : '';

  return (
    <div
      data-song-job-bar
      className="fixed inset-x-0 bottom-[calc(var(--tab-h,56px)+env(safe-area-inset-bottom,0px))] z-40 px-3 md:bottom-4"
    >
      <Link
        href={`/songs/${job.songId}`}
        onClick={() => {
          if (ready) {
            localStorage.removeItem(JOB_KEY);
            setJob(null);
          }
        }}
        className="mx-auto flex max-w-3xl flex-col gap-2 rounded-[14px] border border-white/10 bg-[#14141C]/95 px-4 py-3 shadow-lg"
      >
        <div className="flex items-center justify-between gap-3 text-sm text-[#F5F4F8]">
          <span className="truncate font-medium">
            {job.title || 'Untitled song'}
            {job.artistName ? ` · ${job.artistName}` : ''}
          </span>
          <span className="shrink-0 text-xs text-[#8B8896]">
            {ready ? 'Tap to play' : `${label}${eta}`}
          </span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-[#2A2A38]" aria-hidden>
          <div
            className={`h-full rounded-full bg-[#E8E6F2] ${ready ? 'w-full' : 'song-job-bar-fill'}`}
          />
        </div>
      </Link>
    </div>
  );
}

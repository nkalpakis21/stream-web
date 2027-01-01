'use client';

import { useState, useEffect } from 'react';
import type { LyricsData } from '@/lib/utils/lyrics';
import { LyricsViewer } from './LyricsViewer';
import { LyricsControls } from './LyricsControls';

export type DisplayMode = 'minimal' | 'immersive' | 'shareable';

interface LyricsSectionProps {
  lyrics: LyricsData | null;
  songTitle: string;
  artistName: string;
  albumCoverUrl?: string | null;
  audioUrl?: string | null;
  currentTime?: number;
  isPlaying?: boolean;
}

export function LyricsSection({
  lyrics,
  songTitle,
  artistName,
  albumCoverUrl,
  audioUrl,
  currentTime = 0,
  isPlaying = false,
}: LyricsSectionProps) {
  const [mode, setMode] = useState<DisplayMode>('minimal');
  const [isExpanded, setIsExpanded] = useState(true);

  useEffect(() => {
    if (mode !== 'immersive') return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMode('minimal');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mode]);

  if (!lyrics || !lyrics.raw) {
    return null;
  }

  return (
    <section className="w-full">
      {mode === 'minimal' && (
        <div className="lyrics-card">
          <div className="lyrics-card-head">
            <h3 className="lyrics-card-title">Lyrics</h3>
            <div className="lyrics-card-actions">
              <button
                type="button"
                className="lyrics-icon-btn"
                onClick={() => setMode('immersive')}
                aria-label="View lyrics in immersive mode"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden>
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 3H5a2 2 0 00-2 2v3m18 0V5a2 2 0 00-2-2h-3m0 18h3a2 2 0 002-2v-3M3 16v3a2 2 0 002 2h3" />
                </svg>
              </button>
              <button
                type="button"
                className="lyrics-icon-btn"
                onClick={() => setIsExpanded(!isExpanded)}
                aria-expanded={isExpanded}
                aria-label={isExpanded ? 'Collapse lyrics' : 'Expand lyrics'}
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  aria-hidden
                  className={isExpanded ? 'lyrics-chevron-open' : undefined}
                >
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                </svg>
              </button>
            </div>
          </div>

          {isExpanded && (
            <LyricsViewer
              lyrics={lyrics}
              mode={mode}
              currentTime={currentTime}
              isPlaying={isPlaying}
              audioUrl={audioUrl}
            />
          )}
        </div>
      )}

      {mode === 'immersive' && (
        <div className="fixed inset-0 z-50 bg-gradient-to-br from-background via-background to-muted/20 backdrop-blur-md animate-in fade-in duration-500">
          <div className="h-full overflow-y-auto">
            <div className="max-w-4xl mx-auto px-6 py-16">
              <button
                onClick={() => setMode('minimal')}
                className="mb-12 flex items-center gap-3 text-muted-foreground hover:text-foreground transition-all duration-300 group"
                aria-label="Close immersive view"
              >
                <div className="p-2 rounded-xl bg-muted/50 group-hover:bg-muted transition-colors">
                  <svg
                    className="w-5 h-5"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M6 18L18 6M6 6l12 12"
                    />
                  </svg>
                </div>
                <span className="font-medium">Close</span>
              </button>
              {albumCoverUrl && (
                <div className="absolute inset-0 overflow-hidden pointer-events-none opacity-5">
                  <div 
                    className="absolute inset-0 bg-cover bg-center blur-3xl scale-150"
                    style={{ backgroundImage: `url(${albumCoverUrl})` }}
                  />
                </div>
              )}
              <div className="relative">
                <LyricsViewer
                  lyrics={lyrics}
                  mode={mode}
                  currentTime={currentTime}
                  isPlaying={isPlaying}
                  audioUrl={audioUrl}
                />
                <LyricsControls
                  mode={mode}
                  onModeChange={setMode}
                  lyrics={lyrics}
                  songTitle={songTitle}
                  artistName={artistName}
                  albumCoverUrl={albumCoverUrl}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {mode === 'shareable' && (
        <div className="bg-card rounded-xl border border-border p-8">
          <LyricsViewer
            lyrics={lyrics}
            mode={mode}
            currentTime={currentTime}
            isPlaying={isPlaying}
            audioUrl={audioUrl}
          />
          <LyricsControls
            mode={mode}
            onModeChange={setMode}
            lyrics={lyrics}
            songTitle={songTitle}
            artistName={artistName}
            albumCoverUrl={albumCoverUrl}
          />
        </div>
      )}
    </section>
  );
}


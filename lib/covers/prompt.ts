/**
 * Cover artwork + Luma loop prompts for song covers.
 * Title, song prompt, and lyrics are visual and mood inspiration only.
 * Artist identity and look photos stay out of the cover prompt.
 */

function clip(value: string, max: number): string {
  const trimmed = value.trim();
  if (trimmed.length <= max) return trimmed;
  return `${trimmed.slice(0, max).trim()}…`;
}

export const COVER_NO_TEXT_INSTRUCTION =
  'The image must contain NO text of any kind: no text, words, letters, numbers, titles, subtitles, banners, badges, logos, or watermarks anywhere in the image.';

export interface CoverPromptInput {
  title?: string | null;
  songPrompt?: string | null;
  lyrics?: string | null;
}

export function buildCoverPosterPrompt(input: CoverPromptInput): string {
  const title = clip(input.title || '', 80) || 'Untitled';
  const parts: string[] = [
    `Square album cover artwork inspired by the song "${title}".`,
    'Use the song title, song prompt, and lyrics only as visual and mood inspiration.',
  ];

  const songPrompt = input.songPrompt ? clip(input.songPrompt, 1000) : '';
  if (songPrompt) {
    parts.push(songPrompt);
  }

  const lyrics = input.lyrics ? clip(input.lyrics, 5000) : '';
  if (lyrics) {
    parts.push(lyrics);
  }

  parts.push(COVER_NO_TEXT_INSTRUCTION);
  return parts.join(' ');
}

export function buildCoverLoopPrompt(input: CoverPromptInput): string {
  const title = clip(input.title || '', 80) || 'Untitled';
  const parts: string[] = [
    `Seamless looping motion of this square album cover artwork for "${title}".`,
    'Stay in the song\'s world: atmosphere and environment from the lyrics and song direction.',
    'Abstract atmospheric movement: slow camera drift, drifting light, particles, color bloom, gentle parallax.',
    'Prefer vibe and environment over faces. Do not invent new people or animate a talking head.',
    COVER_NO_TEXT_INSTRUCTION,
    'Seamless loop, beginning blended with the end.',
  ];
  const songPrompt = input.songPrompt ? clip(input.songPrompt, 280) : '';
  if (songPrompt) {
    parts.push(`Atmosphere from the song: ${songPrompt}`);
  }
  const lyrics = input.lyrics ? clip(input.lyrics, 220) : '';
  if (lyrics) {
    parts.push(`Lyric atmosphere: ${lyrics}`);
  }
  return parts.join(' ');
}

export function clipCoverError(message: string, max = 400): string {
  return clip(message, max);
}

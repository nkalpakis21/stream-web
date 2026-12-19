/**
 * Cover poster + Luma loop prompts for song covers.
 * The poster prompt is the song title, then this song's prompt and lyrics.
 * Artist identity and look photos stay out of the poster prompt.
 */

function clip(value: string, max: number): string {
  const trimmed = value.trim();
  if (trimmed.length <= max) return trimmed;
  return `${trimmed.slice(0, max).trim()}…`;
}

export interface CoverPromptInput {
  title?: string | null;
  songPrompt?: string | null;
  lyrics?: string | null;
}

export function buildCoverPosterPrompt(input: CoverPromptInput): string {
  const title = clip(input.title || '', 80) || 'Untitled';
  const parts: string[] = [`Album poster for the song "${title}".`];

  const songPrompt = input.songPrompt ? clip(input.songPrompt, 1000) : '';
  if (songPrompt) {
    parts.push(songPrompt);
  }

  const lyrics = input.lyrics ? clip(input.lyrics, 5000) : '';
  if (lyrics) {
    parts.push(lyrics);
  }

  return parts.join(' ');
}

export function buildCoverLoopPrompt(input: CoverPromptInput): string {
  const title = clip(input.title || '', 80) || 'Untitled';
  const parts: string[] = [
    `Seamless looping motion of this album poster for "${title}".`,
    'Stay in the song\'s world: atmosphere and environment from the lyrics and song direction.',
    'Abstract atmospheric movement: slow camera drift, drifting light, particles, color bloom, gentle parallax.',
    'Prefer vibe and environment over faces. Do not invent new people or animate a talking head.',
    'No text, no watermark, no logo. Seamless loop, beginning blended with the end.',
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

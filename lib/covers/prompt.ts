/**
 * Cover poster + Luma loop prompts for song covers.
 * The poster prompt stays on this song's title, story, mood, and scene.
 * Artist identity comes only from the look/avatar photo in image_urls.
 * Artist name, lore, and styleDNA.influences stay out of the poster prompt.
 */

function clip(value: string, max: number): string {
  const trimmed = value.trim();
  if (trimmed.length <= max) return trimmed;
  return `${trimmed.slice(0, max).trim()}…`;
}

function csv(values?: string[]): string {
  return (values ?? []).map(v => v.trim()).filter(Boolean).join(', ');
}

export interface CoverPromptInput {
  artistName?: string | null;
  title?: string | null;
  songPrompt?: string | null;
  lyrics?: string | null;
  lore?: string | null;
  genres?: string[];
  moods?: string[];
  influences?: string[];
}

export function buildCoverPosterPrompt(input: CoverPromptInput): string {
  const title = clip(input.title || 'Untitled', 80);
  const parts: string[] = [`Album poster for the song "${title}".`];

  const songPrompt = input.songPrompt ? clip(input.songPrompt, 1000) : '';
  if (songPrompt) {
    parts.push(`Song story and direction: ${songPrompt}`);
  }

  const lyrics = input.lyrics ? clip(input.lyrics, 5000) : '';
  if (lyrics) {
    parts.push(`Scene, imagery, and story from the lyrics, never as on-image text: ${lyrics}`);
  }

  const moods = csv(input.moods);
  const genres = csv(input.genres);
  if (moods) parts.push(`Mood: ${moods}.`);
  if (genres) parts.push(`Sound: ${genres}.`);

  return parts.join(' ');
}

export function buildCoverLoopPrompt(input: CoverPromptInput): string {
  const title = clip(input.title || 'Untitled', 80);
  const moods = csv(input.moods);
  const parts: string[] = [
    `Seamless looping motion of this album poster for "${title}".`,
    'Stay in the song\'s world: atmosphere and environment from the lyrics and song direction.',
    'Abstract atmospheric movement: slow camera drift, drifting light, particles, color bloom, gentle parallax.',
    'Prefer vibe and environment over faces. Do not invent new people or animate a talking head.',
    'No text, no watermark, no logo. Seamless loop, beginning blended with the end.',
  ];
  if (moods) parts.push(`Mood: ${moods}.`);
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

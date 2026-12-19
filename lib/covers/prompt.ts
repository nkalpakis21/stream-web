/**
 * Cover poster + Luma loop prompts for song covers.
 * The poster prompt stays on this song's title, story, mood, and scene.
 * Shared art direction lives in the Nano Banana system prompt.
 * Artist look photos are never used as i2i references here.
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

export const COVER_POSTER_SYSTEM_PROMPT = [
  'Create one square album poster for a single song.',
  'Make the image specific to this song: invent a distinct setting, composition, camera angle, lighting, wardrobe, and color story from the title, story, and mood.',
  'Do not fall back to a stock sunset beach, palm-tree silhouette, night-drive road, or the same portrait unless this song is actually about that scene.',
  'Cinematic graphic poster, bold composition, rich color, print-quality still.',
  'No typography, no title text, no lyrics painted on the image, no watermark, no logo, no collage border.',
  'Do not copy or restyle a reference photo, locked look, or plain headshot. Do not default to a studio portrait.',
  'Single cohesive poster, not a photograph dump, not a crowd.',
].join(' ');

export function buildCoverPosterPrompt(input: CoverPromptInput): string {
  const artist = clip(input.artistName || 'an original music artist', 80);
  const title = clip(input.title || 'Untitled', 80);
  const parts: string[] = [`Album poster for the song "${title}".`];

  const songPrompt = input.songPrompt ? clip(input.songPrompt, 500) : '';
  if (songPrompt) {
    parts.push(`Song story and direction: ${songPrompt}`);
  }

  const lyrics = input.lyrics ? clip(input.lyrics, 480) : '';
  if (lyrics) {
    parts.push(`Scene, imagery, and story from the lyrics, never as on-image text: ${lyrics}`);
  }

  const moods = csv(input.moods);
  const genres = csv(input.genres);
  if (moods) parts.push(`Mood: ${moods}.`);
  if (genres) parts.push(`Sound: ${genres}.`);

  const lore = input.lore ? clip(input.lore, 140) : '';
  parts.push(
    lore
      ? `Light artist context: "${artist}" — ${lore}.`
      : `Light artist context: "${artist}".`
  );
  parts.push(
    `Choose a scene and composition that belong to "${title}" specifically. A figure may suggest ${artist}, or the environment can carry the image.`
  );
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

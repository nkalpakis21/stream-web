/**
 * Shared song and artist limits. Web, iOS, and Firestore rules read these.
 * Artist names use 50, matching firestore.rules. The old create-flow cap of 32
 * was the stricter UI limit, not a rules limit.
 */

import { z } from 'zod';
import { trimToBoundary } from './trimToBoundary';

export { trimToBoundary };

export const SONG_RULES_VERSION = 'char-limit-parity-1';

export const SONG_PROMPT_MAX = 1000;
export const SONG_LYRICS_MAX = 5000;
export const SONG_TITLE_MAX = 300;
export const MUSIC_STYLE_MAX_LENGTH = 1000;
export const VOCAL_STYLE_MAX = 280;
export const ARTIST_NAME_MIN = 2;
export const ARTIST_NAME_MAX = 50;

/** Client song shells now store the same prompt length the rules allow. */
export const SONG_SHELL_PROMPT_MAX = 1000;
export const SONG_SHELL_LYRICS_MAX = 5000;

export const songPromptSchema = z.string().trim().min(1).max(SONG_PROMPT_MAX);
export const songLyricsSchema = z.string().max(SONG_LYRICS_MAX);
export const songTitleSchema = z.string().trim().min(1).max(SONG_TITLE_MAX);
export const musicStyleSchema = z.string().max(MUSIC_STYLE_MAX_LENGTH);
export const vocalStyleSchema = z.string().max(VOCAL_STYLE_MAX);
export const artistNameSchema = z
  .string()
  .trim()
  .min(ARTIST_NAME_MIN)
  .max(ARTIST_NAME_MAX)
  .regex(/^[a-zA-Z0-9\s\-_]+$/);

export const TRIM_NOTICE = {
  prompt: 'Shortened to fit 1,000 characters',
  lyrics: 'Shortened to fit 5,000 characters',
  title: 'Shortened to fit 300 characters',
  style: 'Shortened to fit 1,000 characters',
  vocal: 'Shortened to fit 280 characters',
  artist: 'Shortened to fit 50 characters',
} as const;

/** Keep user text within max. Over-limit text is cut at a word boundary. */
export function fitUserText(text: string, max: number): { text: string; trimmed: boolean } {
  if (text.length <= max) return { text, trimmed: false };
  return { text: trimToBoundary(text, max), trimmed: true };
}

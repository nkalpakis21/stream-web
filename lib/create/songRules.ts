/**
 * Shared song and artist limits, plus Song helper proposal rules.
 * Web, iOS, and Firestore rules read the limits from here.
 * Artist names use 50, matching firestore.rules.
 *
 * Bump SONG_RULES_VERSION when this file changes, then regenerate the iOS copy.
 */

import { z } from 'zod';
import { trimToBoundary } from './trimToBoundary';

export { trimToBoundary };

export const SONG_RULES_VERSION = 'song-helper-v1.2';

export const SONG_PROMPT_MAX = 1000;
export const SONG_LYRICS_MAX = 5000;
export const SONG_TITLE_MAX = 300;
export const MUSIC_STYLE_MAX_LENGTH = 1000;
export const VOCAL_STYLE_MAX = 280;
export const SONG_VOCAL_STYLE_MAX = VOCAL_STYLE_MAX;
export const ARTIST_NAME_MIN = 2;
export const ARTIST_NAME_MAX = 50;

export const SONG_SHELL_PROMPT_MAX = 1000;
export const SONG_SHELL_LYRICS_MAX = 5000;

export const SONG_HELPER_MESSAGE_MAX = 2000;
export const SONG_HELPER_REPLY_MAX = 2000;
export const SONG_HELPER_RECENT_MESSAGES = 12;
export const SONG_HELPER_DAILY_MESSAGE_CAP = 30;
export const SONG_HELPER_PROMPT_MIN = 700;
export const SONG_HELPER_TARGET_PROMPT = 1000;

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

export const MUSICGPT_FIELDS = [
  'prompt',
  'lyrics',
  'music_style',
  'make_instrumental',
  'gender',
] as const;

export const FEEL_LABELS = [
  'Hype',
  'Chill',
  'Happy',
  'Sad',
  'Romantic',
  'Dreamy',
  'Dark',
  'Angry',
] as const;

export const songProposalSchema = z.object({
  prompt: z.string(),
  style: z.string(),
  lyrics: z.string(),
  artistId: z.string().nullable(),
  artistName: z.string().nullable(),
  title: z.string().nullable(),
});

export type SongProposal = z.infer<typeof songProposalSchema>;

export const songHelperTurnSchema = z.object({
  reply: z.string(),
  proposal: songProposalSchema.nullable(),
  switchToVersion: z.number().int().positive().nullable(),
  offTopic: z.boolean(),
});

export type SongHelperTurn = z.infer<typeof songHelperTurnSchema>;

/** Keep user text within max. Over-limit text is cut at a word boundary. */
export function fitUserText(text: string, max: number): { text: string; trimmed: boolean } {
  if (text.length <= max) return { text, trimmed: false };
  return { text: trimToBoundary(text, max), trimmed: true };
}

export function combinedPromptLength(prompt: string, style: string): number {
  const left = prompt.trim();
  const right = style.trim();
  if (!left) return right.length;
  if (!right) return left.length;
  return left.length + 1 + right.length;
}

export function appendStyleToPrompt(prompt: string, style: string): string {
  const left = prompt.trim();
  const right = style.trim();
  if (!right) return left;
  if (!left) return right;
  return `${left} ${right}`;
}

/** Shorten at a sentence or word boundary. Never cut a word in half. */
export function shortenAtBoundary(text: string, max: number): { text: string; shortened: boolean } {
  const value = text.trim();
  if (value.length <= max) return { text: value, shortened: false };
  return { text: trimToBoundary(value, max), shortened: true };
}

export function fitPromptAndStyle(
  prompt: string,
  style: string
): { prompt: string; style: string; shortened: boolean } {
  let nextPrompt = prompt.trim();
  let nextStyle = style.trim();
  let shortened = false;

  if (nextStyle.length > MUSIC_STYLE_MAX_LENGTH) {
    const cut = shortenAtBoundary(nextStyle, MUSIC_STYLE_MAX_LENGTH);
    nextStyle = cut.text;
    shortened = shortened || cut.shortened;
  }

  if (combinedPromptLength(nextPrompt, nextStyle) <= SONG_PROMPT_MAX) {
    return { prompt: nextPrompt, style: nextStyle, shortened };
  }

  const styleBudget = Math.min(nextStyle.length, Math.max(0, SONG_PROMPT_MAX - 1));
  if (nextStyle.length > styleBudget) {
    const cut = shortenAtBoundary(nextStyle, styleBudget);
    nextStyle = cut.text;
    shortened = true;
  }

  const promptBudget = nextStyle ? SONG_PROMPT_MAX - nextStyle.length - 1 : SONG_PROMPT_MAX;
  if (nextPrompt.length > promptBudget) {
    const cut = shortenAtBoundary(nextPrompt, Math.max(0, promptBudget));
    nextPrompt = cut.text;
    shortened = true;
  }

  if (combinedPromptLength(nextPrompt, nextStyle) > SONG_PROMPT_MAX) {
    const combined = appendStyleToPrompt(nextPrompt, nextStyle);
    const cut = shortenAtBoundary(combined, SONG_PROMPT_MAX);
    return { prompt: cut.text, style: '', shortened: true };
  }

  return { prompt: nextPrompt, style: nextStyle, shortened };
}

export function fitLyrics(lyrics: string): { lyrics: string; shortened: boolean } {
  const cut = shortenAtBoundary(lyrics, SONG_LYRICS_MAX);
  return { lyrics: cut.text, shortened: cut.shortened };
}

export function fitTitle(title: string | null | undefined): string | null {
  if (typeof title !== 'string') return null;
  const trimmed = title.trim();
  if (!trimmed) return null;
  return shortenAtBoundary(trimmed, SONG_TITLE_MAX).text;
}

export type ArtistRuleContext = {
  id: string;
  name: string;
  moods?: readonly string[] | null;
  vocalIdentity?: string | null;
  lore?: string | null;
};

export function renderSongRulesPrompt(): string {
  return [
    `Song helper rules ${SONG_RULES_VERSION}.`,
    'You are Producer, an all-knowing master producer. You know how existing records are built: arrangement, groove, harmony, vocal delivery, and mix. You help the user make one song. Stay on that topic. If they ask for anything else, set offTopic true and reply with a short decline.',
    'You only propose. You never generate a song, image, or audio. Nothing is made until the user taps Generate song.',
    'When you propose a song, fill proposal with prompt, style, lyrics, artistId, artistName, and title.',
    'When the user names a reference song or artist, break that sound into concrete ingredients before you write: subgenre, BPM and key, drum pattern, bass, synths, guitars and other instruments, vocal style and delivery, song structure with section lengths, and production or mix feel. Use those ingredients to write the generator prompt. Do not stop at a mood label or a one-line vibe.',
    'If search tools are available, look up the real tempo, key, instrumentation, and credits of a named reference track, then use what you find. If search fails or finds nothing, keep going from what you know and still write a full proposal.',
    'The create form has no style field. Style or mood is written as text and later appended to the prompt.',
    `The proposal prompt is the generator prompt. Write ${SONG_HELPER_PROMPT_MIN} to ${SONG_HELPER_TARGET_PROMPT} characters of concrete production detail, using most of that budget, without padding, filler, or repeated adjectives. Prompt plus style together must stay at or under ${SONG_PROMPT_MAX} characters, so keep style short.`,
    `Style text stays at or under ${MUSIC_STYLE_MAX_LENGTH} characters. Lyrics stay at or under ${SONG_LYRICS_MAX} characters. Title stays at or under ${SONG_TITLE_MAX} characters.`,
    `Mood goes into the style text. Use the existing mood words when they fit: ${FEEL_LABELS.join(', ')}.`,
    'Do not say a Feel or energy option will change the song. Those older controls are ignored.',
    'If the user mentions a real artist, you may keep that name in the proposal prompt or style. Do not add a real artist name the user did not mention.',
    'Do not reproduce copyrighted lyrics. Write original lyrics that fit the new song.',
    'If the user asks to use an earlier proposal, such as "use the first one", set switchToVersion to that version number and leave proposal null. Do not rewrite that draft.',
    'If the user says generate, do not generate. Tell them to tap Generate song. The app uses the current saved draft.',
    'A prose reply with no new song leaves proposal null.',
    'Never mention coins, crypto, wallets, or managers.',
    'Never include secrets, API keys, or internal ids other than the artist ids you were given.',
    `MusicGPT fields you may describe in style text: ${MUSICGPT_FIELDS.join(', ')}. Never invent a voice_id.`,
    'Return JSON only, matching the schema: reply, proposal, switchToVersion, offTopic.',
  ].join('\n');
}

export function renderArtistContext(artists: readonly ArtistRuleContext[]): string {
  if (!artists.length) return 'The user has no artists yet.';
  return artists
    .map(artist => {
      const moods = (artist.moods ?? []).filter(Boolean).join(', ') || 'none listed';
      const vocal = artist.vocalIdentity?.trim() || 'not set';
      const lore = artist.lore?.trim() ? trimToBoundary(artist.lore.trim(), 280) : 'none';
      return `- ${artist.name} (id ${artist.id}): moods ${moods}; vocal ${vocal}; lore ${lore}`;
    })
    .join('\n');
}

export function songRulesFingerprint(): string {
  return [
    SONG_RULES_VERSION,
    SONG_PROMPT_MAX,
    SONG_LYRICS_MAX,
    SONG_TITLE_MAX,
    MUSIC_STYLE_MAX_LENGTH,
    SONG_VOCAL_STYLE_MAX,
    SONG_HELPER_DAILY_MESSAGE_CAP,
    MUSICGPT_FIELDS.join(','),
    FEEL_LABELS.join(','),
  ].join('|');
}

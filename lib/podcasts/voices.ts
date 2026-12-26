/**
 * Curated Gemini 3.8 Flash TTS preset voices for AI Podcasts.
 * Distinct timbres; ids match Gemini prebuilt voiceName values.
 */

export type PodcastVoice = {
  id: string;
  label: string;
  blurb: string;
};

export const PODCAST_VOICES: readonly PodcastVoice[] = [
  { id: 'Kore', label: 'Steady', blurb: 'Female' },
  { id: 'Puck', label: 'Upbeat', blurb: 'Male' },
  { id: 'Charon', label: 'Deep', blurb: 'Male' },
  { id: 'Fenrir', label: 'Energetic', blurb: 'Male' },
  { id: 'Leda', label: 'Youthful', blurb: 'Female' },
  { id: 'Orus', label: 'Warm', blurb: 'Male' },
  { id: 'Zephyr', label: 'Bright', blurb: 'Female' },
  { id: 'Aoede', label: 'Relaxed', blurb: 'Female' },
] as const;

export const PODCAST_VOICE_IDS = PODCAST_VOICES.map(voice => voice.id);

export function isPodcastVoiceId(value: unknown): value is string {
  return typeof value === 'string' && PODCAST_VOICE_IDS.includes(value);
}

export function cleanVoiceIds(mode: 'solo' | 'conversation', ids: unknown): string[] | null {
  const count = mode === 'solo' ? 1 : 2;
  if (!Array.isArray(ids) || ids.length !== count) return null;
  if (!ids.every(isPodcastVoiceId)) return null;
  if (mode === 'conversation' && ids[0] === ids[1]) return null;
  return ids as string[];
}

export function defaultVoiceIds(mode: 'solo' | 'conversation'): string[] {
  return mode === 'solo' ? ['Kore'] : ['Kore', 'Puck'];
}

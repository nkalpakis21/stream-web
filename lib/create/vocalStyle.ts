/**
 * Open vocal styling for MusicGPT v7.
 *
 * Songs never send `voice_id`. That field forces the v6 model.
 * Style text is folded into `music_style`, and gender is sent only when
 * the owner picks female or male.
 *
 * Legacy artists may still have a curated `voiceSlug`. That slug is read
 * as vocal style text. It is not sent as a voice id.
 */

import { isVoiceSlug, voiceBySlug } from '@/lib/voices/streamstarVoices';
import { trimToBoundary } from '@/lib/create/trimToBoundary';
import { VOCAL_STYLE_MAX } from '@/lib/create/songRules';

export { VOCAL_STYLE_MAX };

export const VOCAL_GENDERS = ['female', 'male'] as const;
export type VocalGender = (typeof VOCAL_GENDERS)[number];

export const VOCAL_REGISTERS = ['low', 'mid', 'high'] as const;
export type VocalRegister = (typeof VOCAL_REGISTERS)[number];

export const VOCAL_DELIVERIES = ['soft', 'clear', 'raspy', 'powerful', 'breathy'] as const;
export type VocalDelivery = (typeof VOCAL_DELIVERIES)[number];

export type VocalStyleInput = {
  description?: string | null;
  gender?: string | null;
  register?: string | null;
  delivery?: string | null;
};

export type ComposedVocalStyle = {
  styleText: string;
  gender?: VocalGender;
};

function clip(value: string | null | undefined, max: number): string {
  if (typeof value !== 'string') return '';
  return trimToBoundary(value.trim(), max);
}

export function parseVocalGender(value: unknown): VocalGender | null {
  return value === 'female' || value === 'male' ? value : null;
}

export function parseVocalRegister(value: unknown): VocalRegister | null {
  return value === 'low' || value === 'mid' || value === 'high' ? value : null;
}

export function parseVocalDelivery(value: unknown): VocalDelivery | null {
  return VOCAL_DELIVERIES.find(item => item === value) ?? null;
}

/** Public line for a legacy preset. Locked prompts stay off the client. */
export function legacyVoiceStyleText(slug: unknown): string {
  const voice = voiceBySlug(slug);
  if (!voice) return '';
  return `${voice.name}: ${voice.descriptor}`;
}

/**
 * Prefer saved vocalIdentity. A legacy slug fills the gap so older artists
 * still show a vocal style instead of an empty field.
 */
export function vocalStyleFromArtist(input: {
  vocalIdentity?: string | null;
  voiceSlug?: string | null;
}): string {
  const saved = clip(input.vocalIdentity, VOCAL_STYLE_MAX);
  if (saved) return saved;
  return legacyVoiceStyleText(input.voiceSlug);
}

export function composeVocalStyle(input: VocalStyleInput): ComposedVocalStyle {
  const parts: string[] = [];
  const description = clip(input.description, VOCAL_STYLE_MAX);
  if (description) parts.push(description);
  const gender = parseVocalGender(input.gender);
  if (gender) parts.push(`${gender} vocal`);
  const register = parseVocalRegister(input.register);
  if (register) parts.push(`${register} register`);
  const delivery = parseVocalDelivery(input.delivery);
  if (delivery) parts.push(`${delivery} delivery`);
  return {
    styleText: parts.join(', '),
    ...(gender ? { gender } : {}),
  };
}

/** Append vocal style onto artist DNA without exceeding the style cap. */
export function appendVocalStyle(musicStyle: string | undefined, styleText: string, max = 1000): string | undefined {
  const vocal = styleText.trim();
  const base = musicStyle?.trim() ?? '';
  if (!vocal) return base || undefined;
  if (base && base.toLowerCase().includes(vocal.toLowerCase())) return trimToBoundary(base, max);
  const combined = base ? `${base}. ${vocal}` : vocal;
  if (combined.length <= max) return combined;
  return trimToBoundary(combined, max);
}

export function legacyGenderFromSlug(slug: unknown): VocalGender | null {
  if (!isVoiceSlug(slug)) return null;
  return voiceBySlug(slug)?.gender ?? null;
}

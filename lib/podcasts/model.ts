/**
 * Streamstar AI Podcasts v1 — shared types, caps, and validation.
 * Top-level Firestore collections, decoupled from artists and songs.
 */

export const PODCAST_SERIES_COLLECTION = 'podcastSeries';
export const PODCAST_EPISODES_COLLECTION = 'podcastEpisodes';
export const PODCAST_QUOTA_COLLECTION = 'podcastGenerationQuota';

export const PODCAST_TOPIC_MAX = 280;
export const PODCAST_TITLE_MAX = 120;
export const PODCAST_SERIES_TITLE_MAX = 80;
export const PODCAST_SERIES_DESCRIPTION_MAX = 500;
export const PODCAST_HOST_NAME_MAX = 40;
export const PODCAST_DAILY_EPISODE_CAP = 2;
export const PODCAST_TARGET_MAX_SEC = 300;
export const PODCAST_PIPELINE_MAX_SEC = 360;
export const PODCAST_RESUME_MIN_SEC = 10;

export const SPEAKER_MODES = ['solo', 'conversation'] as const;
export type SpeakerMode = (typeof SPEAKER_MODES)[number];

export const LENGTH_PRESETS = ['3min', '5min'] as const;
export type LengthPreset = (typeof LENGTH_PRESETS)[number];

export const SOLO_FORMATS = ['monologue', 'story', 'deep_dive'] as const;
export const CONVERSATION_FORMATS = ['banter', 'interview', 'deep_dive'] as const;
export type SoloFormat = (typeof SOLO_FORMATS)[number];
export type ConversationFormat = (typeof CONVERSATION_FORMATS)[number];
export type PodcastFormat = SoloFormat | ConversationFormat;

export const EPISODE_STATUSES = ['generating', 'ready', 'failed'] as const;
export type EpisodeStatus = (typeof EPISODE_STATUSES)[number];

export const PLAYBACK_RATES = [1, 1.25, 1.5, 2] as const;
export type PlaybackRate = (typeof PLAYBACK_RATES)[number];

export const LENGTH_WORD_TARGETS: Record<LengthPreset, number> = {
  '3min': 450,
  '5min': 750,
};

export const LENGTH_LABELS: Record<LengthPreset, string> = {
  '3min': '3 min',
  '5min': '5 min',
};

export const FORMAT_LABELS: Record<PodcastFormat, string> = {
  monologue: 'Monologue',
  story: 'Story',
  deep_dive: 'Deep dive',
  banter: 'Banter',
  interview: 'Interview',
};

export type PodcastSeries = {
  id: string;
  createdBy: string;
  creatorName: string | null;
  creatorHandle: string | null;
  title: string;
  description: string;
  category: string | null;
  coverUrl: string | null;
  defaultSpeakerMode: SpeakerMode;
  defaultHostNames: string[];
  defaultVoiceIds: string[];
  isPublic: boolean;
  episodeCount: number;
  createdAt: string | null;
  updatedAt: string | null;
};

export type PodcastEpisode = {
  id: string;
  seriesId: string;
  seriesTitle: string;
  createdBy: string;
  title: string;
  description: string;
  topicPrompt: string;
  episodeNumber: number;
  speakerMode: SpeakerMode;
  hostNames: string[];
  voiceIds: string[];
  format: PodcastFormat;
  lengthPreset: LengthPreset;
  durationSec: number;
  scriptText: string;
  status: EpisodeStatus;
  errorMessage: string | null;
  audioUrl: string | null;
  coverUrl: string | null;
  isPublic: boolean;
  playCount: number;
  createdAt: string | null;
  publishedAt: string | null;
};

export type PublicPodcastEpisode = Omit<PodcastEpisode, 'scriptText' | 'createdBy'> & {
  createdBy?: string;
};

const ID = /^[A-Za-z0-9_-]{1,128}$/;

export function isPodcastId(value: unknown): value is string {
  return typeof value === 'string' && ID.test(value);
}

export function isSpeakerMode(value: unknown): value is SpeakerMode {
  return value === 'solo' || value === 'conversation';
}

export function isLengthPreset(value: unknown): value is LengthPreset {
  return value === '3min' || value === '5min';
}

export function formatsForMode(mode: SpeakerMode): readonly PodcastFormat[] {
  return mode === 'solo' ? SOLO_FORMATS : CONVERSATION_FORMATS;
}

export function isFormatForMode(mode: SpeakerMode, value: unknown): value is PodcastFormat {
  return typeof value === 'string' && (formatsForMode(mode) as readonly string[]).includes(value);
}

export function hostCountForMode(mode: SpeakerMode): 1 | 2 {
  return mode === 'solo' ? 1 : 2;
}

export function clipText(value: unknown, max: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, max);
}

export function cleanHostNames(mode: SpeakerMode, names: unknown): string[] | null {
  const count = hostCountForMode(mode);
  if (!Array.isArray(names) || names.length !== count) return null;
  const cleaned = names.map(name => clipText(name, PODCAST_HOST_NAME_MAX));
  if (cleaned.some(name => name.length < 1)) return null;
  return cleaned;
}

export function hostsSubtitle(hostNames: string[] | null | undefined, seriesTitle?: string | null): string {
  const hosts = (hostNames ?? []).map(name => name.trim()).filter(Boolean);
  if (hosts.length >= 2) return `${hosts[0]} & ${hosts[1]}`;
  if (hosts.length === 1) return hosts[0];
  return (seriesTitle ?? '').trim();
}

export function formatDurationBadge(seconds: number | null | undefined): string {
  if (seconds == null || !Number.isFinite(seconds) || seconds <= 0) return '0:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function nextPlaybackRate(current: number): PlaybackRate {
  const index = PLAYBACK_RATES.findIndex(rate => rate === current);
  if (index < 0) return 1;
  return PLAYBACK_RATES[(index + 1) % PLAYBACK_RATES.length];
}

export function playbackRateLabel(rate: number): string {
  if (rate === 1.25) return '1.25x';
  if (rate === 1.5) return '1.5x';
  if (rate === 2) return '2x';
  return '1x';
}

export function autoEpisodeTitle(topic: string, seriesTitle: string): string {
  const clipped = clipText(topic, 72);
  if (clipped) return clipped;
  const series = clipText(seriesTitle, 72);
  return series || 'Untitled episode';
}

export function resumeStorageKey(episodeId: string): string {
  return `streamstar.podcast.resume.${episodeId}`;
}

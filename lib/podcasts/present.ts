import type { PodcastEpisode, PodcastSeries } from './model';
import { hostsSubtitle } from './model';

export function seriesFromDoc(id: string, data: Record<string, unknown>): PodcastSeries {
  return {
    id,
    createdBy: String(data.createdBy ?? ''),
    creatorName: typeof data.creatorName === 'string' ? data.creatorName : null,
    creatorHandle: typeof data.creatorHandle === 'string' ? data.creatorHandle : null,
    title: typeof data.title === 'string' ? data.title : 'Untitled series',
    description: typeof data.description === 'string' ? data.description : '',
    category: typeof data.category === 'string' ? data.category : null,
    coverUrl: typeof data.coverUrl === 'string' ? data.coverUrl : null,
    defaultSpeakerMode: data.defaultSpeakerMode === 'conversation' ? 'conversation' : 'solo',
    defaultHostNames: Array.isArray(data.defaultHostNames)
      ? data.defaultHostNames.filter((name): name is string => typeof name === 'string')
      : [],
    defaultVoiceIds: Array.isArray(data.defaultVoiceIds)
      ? data.defaultVoiceIds.filter((idValue): idValue is string => typeof idValue === 'string')
      : [],
    isPublic: data.isPublic !== false,
    episodeCount: typeof data.episodeCount === 'number' ? data.episodeCount : 0,
    createdAt: timestampIso(data.createdAt),
    updatedAt: timestampIso(data.updatedAt),
  };
}

export function episodeFromDoc(id: string, data: Record<string, unknown>): PodcastEpisode {
  const speakerMode = data.speakerMode === 'conversation' ? 'conversation' : 'solo';
  return {
    id,
    seriesId: String(data.seriesId ?? ''),
    seriesTitle: typeof data.seriesTitle === 'string' ? data.seriesTitle : '',
    createdBy: String(data.createdBy ?? ''),
    title: typeof data.title === 'string' && data.title.trim() ? data.title : 'Untitled episode',
    description: typeof data.description === 'string' ? data.description : '',
    topicPrompt: typeof data.topicPrompt === 'string' ? data.topicPrompt : '',
    episodeNumber: typeof data.episodeNumber === 'number' ? data.episodeNumber : 0,
    speakerMode,
    hostNames: Array.isArray(data.hostNames)
      ? data.hostNames.filter((name): name is string => typeof name === 'string')
      : [],
    voiceIds: Array.isArray(data.voiceIds)
      ? data.voiceIds.filter((voice): voice is string => typeof voice === 'string')
      : [],
    format:
      data.format === 'banter' ||
      data.format === 'interview' ||
      data.format === 'deep_dive' ||
      data.format === 'monologue' ||
      data.format === 'story'
        ? data.format
        : speakerMode === 'solo'
          ? 'monologue'
          : 'banter',
    lengthPreset: data.lengthPreset === '5min' ? '5min' : '3min',
    durationSec: typeof data.durationSec === 'number' ? data.durationSec : 0,
    scriptText: typeof data.scriptText === 'string' ? data.scriptText : '',
    status:
      data.status === 'ready' || data.status === 'failed' || data.status === 'generating'
        ? data.status
        : 'generating',
    errorMessage: typeof data.errorMessage === 'string' ? data.errorMessage : null,
    audioUrl: typeof data.audioUrl === 'string' ? data.audioUrl : null,
    coverUrl: typeof data.coverUrl === 'string' ? data.coverUrl : null,
    isPublic: data.isPublic !== false,
    playCount: typeof data.playCount === 'number' ? data.playCount : 0,
    createdAt: timestampIso(data.createdAt),
    publishedAt: timestampIso(data.publishedAt),
  };
}

export function publicEpisode(episode: PodcastEpisode): Omit<PodcastEpisode, 'scriptText'> {
  const { scriptText: _script, ...rest } = episode;
  return rest;
}

export function episodeCardSubtitle(episode: Pick<PodcastEpisode, 'seriesTitle' | 'hostNames'>): string {
  return episode.seriesTitle || hostsSubtitle(episode.hostNames);
}

function timestampIso(value: unknown): string | null {
  if (!value) return null;
  if (typeof value === 'string') return value;
  if (typeof value === 'object' && value !== null) {
    const stamp = value as { toDate?: () => Date; toMillis?: () => number };
    if (typeof stamp.toDate === 'function') return stamp.toDate().toISOString();
    if (typeof stamp.toMillis === 'function') return new Date(stamp.toMillis()).toISOString();
  }
  return null;
}

import { waitUntil } from '@vercel/functions';
import { platformFromRequest, recordFunnelEvent } from '@/lib/server/funnel';
import type { NextRequest } from 'next/server';
import { processPodcastAudio } from './podcastAudio';
import { generateAndStorePodcastCover } from './podcastCover';
import { synthesizeGeminiSpeech } from './gemini';
import { generatePodcastScript } from './podcastScript';
import { uploadPodcastAudio } from './podcastStorage';
import {
  getEpisode,
  getSeries,
  markEpisodeFailed,
  markEpisodeReady,
} from './podcastsAdmin';

export async function runPodcastGeneration(episodeId: string, platform: 'web' | 'ios' | 'unknown') {
  const episode = await getEpisode(episodeId);
  if (!episode || episode.status !== 'generating') return;
  const series = await getSeries(episode.seriesId);
  try {
    const script = await generatePodcastScript({
      seriesTitle: episode.seriesTitle,
      seriesDescription: series?.description ?? '',
      topicPrompt: episode.topicPrompt,
      speakerMode: episode.speakerMode,
      hostNames: episode.hostNames,
      format: episode.format,
      lengthPreset: episode.lengthPreset,
      titleHint: episode.title,
    });
    const speech = await synthesizeGeminiSpeech({
      turns: script.turns,
      speakerMode: episode.speakerMode,
      hostNames: episode.hostNames,
      voiceIds: episode.voiceIds,
    });
    const processed = await processPodcastAudio(speech.bytes, speech.mimeType);
    const audioUrl = await uploadPodcastAudio(episode.id, processed.mp3);
    let coverUrl = episode.coverUrl || series?.coverUrl || null;
    try {
      coverUrl = await generateAndStorePodcastCover({
        kind: 'episode',
        id: episode.id,
        title: script.title || episode.title,
        topic: episode.topicPrompt,
        seriesTitle: episode.seriesTitle,
      });
    } catch (error) {
      console.error('[podcast] cover failed', error instanceof Error ? error.message : error);
    }
    await markEpisodeReady(episode, {
      title: script.title || episode.title,
      scriptText: script.scriptText,
      audioUrl,
      coverUrl,
      durationSec: processed.durationSec,
    });
    await recordFunnelEvent(episode.createdBy, 'podcast_generation_completed', {
      episodeId: episode.id,
      seriesId: episode.seriesId,
    }, platform);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Couldn't generate episode.";
    console.error('[podcast] generation failed', episodeId, message);
    await markEpisodeFailed(episodeId, episode.createdBy, message);
    await recordFunnelEvent(episode.createdBy, 'podcast_generation_failed', {
      episodeId: episode.id,
      seriesId: episode.seriesId,
    }, platform);
  }
}

export function enqueuePodcastGeneration(request: NextRequest, episodeId: string): void {
  const platform = platformFromRequest(request);
  waitUntil(
    runPodcastGeneration(episodeId, platform).catch(error => {
      console.error('[podcast] detached job failed', episodeId, error);
    })
  );
}

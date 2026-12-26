import { generateCoverPoster, isFalConfigured } from '@/lib/ai/fal';
import { downloadRemoteBytes } from '@/lib/covers/storage';
import { renderPodcastPosterPng } from './podcastAudio';
import { uploadPodcastCover } from './podcastStorage';

export async function generateAndStorePodcastCover(input: {
  kind: 'series' | 'episode';
  id: string;
  title: string;
  topic: string;
  seriesTitle: string;
}): Promise<string> {
  if (isFalConfigured()) {
    try {
      const prompt = [
        `Square podcast cover poster for "${input.title}".`,
        `Series: ${input.seriesTitle}.`,
        `Topic: ${input.topic}.`,
        'The poster must show the episode or series title and topic as readable text.',
        'Dark background #0A0A10, ice #E8E6F2 type, no logos, no lime, no coins.',
      ].join(' ');
      const generated = await generateCoverPoster({ prompt });
      const bytes = await downloadRemoteBytes(generated.url);
      return uploadPodcastCover(input.kind, input.id, bytes);
    } catch (error) {
      console.error('[podcast cover] fal failed', error instanceof Error ? error.message : error);
    }
  }

  const png = await renderPodcastPosterPng({
    title: input.title,
    topic: input.topic,
    seriesTitle: input.seriesTitle,
  });
  return uploadPodcastCover(input.kind, input.id, png);
}

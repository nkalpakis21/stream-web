import { generateObject } from 'ai';
import { createXai } from '@ai-sdk/xai';
import {
  songHelperTurnSchema,
  type SongHelperTurn,
} from '@/lib/create/songRules';

export const SONG_HELPER_MODEL = 'grok-4.3';

export function songHelperApiKeyName(): 'AI_GATEWAY_API_KEY' | 'XAI_API_KEY' | null {
  if (process.env.AI_GATEWAY_API_KEY?.trim()) return 'AI_GATEWAY_API_KEY';
  if (process.env.XAI_API_KEY?.trim()) return 'XAI_API_KEY';
  return null;
}

export function isSongHelperModelConfigured(): boolean {
  return songHelperApiKeyName() !== null || process.env.SONG_HELPER_MOCK === 'true';
}

function mockTurn(userText: string): SongHelperTurn {
  const asked = userText.trim().toLowerCase();
  const versionAsk = asked.match(/\buse (?:the )?(first|second|third|\d+)(?: one| version)?\b/);
  if (versionAsk) {
    const word = versionAsk[1];
    const number = word === 'first' ? 1 : word === 'second' ? 2 : word === 'third' ? 3 : Number(word);
    return {
      reply: `Using version ${number}.`,
      proposal: null,
      switchToVersion: number,
      offTopic: false,
    };
  }
  const idea = userText.trim() || 'a late-night drive';
  return {
    reply:
      "Here's a song proposal. Change anything, or tap Use this to put it in the form.",
    proposal: {
      prompt: `A slow, warm song about ${idea}`.slice(0, 400),
      style: 'Late-night R&B, slow, warm and dreamy. Soft electric piano, brushed drums.',
      lyrics: '[Verse]\nHeadlights on the empty lane\n[Chorus]\nLate light, I\'m still driving',
      artistId: null,
      artistName: null,
      title: 'Late Light',
    },
    switchToVersion: null,
    offTopic: false,
  };
}

export async function callSongHelperModel(input: {
  system: string;
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  userText: string;
}): Promise<SongHelperTurn> {
  if (process.env.SONG_HELPER_MOCK === 'true' && process.env.VERCEL_ENV !== 'production') {
    return mockTurn(input.userText);
  }

  const gatewayKey = process.env.AI_GATEWAY_API_KEY?.trim();
  const xaiKey = process.env.XAI_API_KEY?.trim();
  if (!gatewayKey && !xaiKey) {
    throw new Error('Song helper is not configured.');
  }

  const xai = createXai({
    apiKey: xaiKey || gatewayKey,
    ...(gatewayKey && !xaiKey ? { baseURL: 'https://ai-gateway.vercel.sh/v1' } : {}),
  });

  const result = await generateObject({
    model: xai(SONG_HELPER_MODEL),
    schema: songHelperTurnSchema,
    system: input.system,
    messages: input.messages,
    providerOptions: {
      xai: { reasoningEffort: 'none' },
    },
  });
  return result.object;
}

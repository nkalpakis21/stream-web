import { generateText, isStepCount, Output } from 'ai';
import { createXai } from '@ai-sdk/xai';
import {
  songHelperTurnSchema,
  type SongHelperTurn,
} from '@/lib/create/songRules';
import { songHelperShouldSearch } from '@/lib/server/songHelperSearch';

export const SONG_HELPER_MODEL = 'grok-4.3';
export const SONG_HELPER_PLAIN_TIMEOUT_MS = 30_000;
export const SONG_HELPER_SEARCH_TIMEOUT_MS = 45_000;
export const SONG_HELPER_SEARCH_MAX_TURNS = 3;
export const SONG_HELPER_SEARCH_DOMAINS = [
  'wikipedia.org',
  'musicbrainz.org',
  'tunebat.com',
  'songbpm.com',
  'allmusic.com',
] as const;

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

function createSongHelperClient() {
  const gatewayKey = process.env.AI_GATEWAY_API_KEY?.trim();
  const xaiKey = process.env.XAI_API_KEY?.trim();
  if (!gatewayKey && !xaiKey) {
    throw new Error('Producer is not configured.');
  }
  return createXai({
    apiKey: xaiKey || gatewayKey,
    ...(gatewayKey && !xaiKey ? { baseURL: 'https://ai-gateway.vercel.sh/v1' } : {}),
  });
}

async function generateSongHelperTurn(input: {
  system: string;
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  search: boolean;
}): Promise<SongHelperTurn> {
  const xai = createSongHelperClient();
  const result = await generateText({
    model: xai.responses(SONG_HELPER_MODEL),
    output: Output.object({ schema: songHelperTurnSchema }),
    system: input.system,
    messages: input.messages,
    ...(input.search
      ? {
          tools: {
            web_search: xai.tools.webSearch({
              allowedDomains: [...SONG_HELPER_SEARCH_DOMAINS],
              enableImageSearch: false,
              enableImageUnderstanding: false,
            }),
            x_search: xai.tools.xSearch({
              enableImageUnderstanding: false,
              enableVideoUnderstanding: false,
            }),
          },
          stopWhen: isStepCount(4),
        }
      : {}),
    providerOptions: {
      xai: {
        reasoningEffort: 'low',
        ...(input.search ? { maxTurns: SONG_HELPER_SEARCH_MAX_TURNS } : {}),
      },
    },
    timeout: input.search ? SONG_HELPER_SEARCH_TIMEOUT_MS : SONG_HELPER_PLAIN_TIMEOUT_MS,
    maxRetries: 1,
  });
  if (!result.output) {
    throw new Error('Producer returned no proposal.');
  }
  return result.output;
}

export async function callSongHelperModel(input: {
  system: string;
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  userText: string;
}): Promise<SongHelperTurn> {
  if (process.env.SONG_HELPER_MOCK === 'true' && process.env.VERCEL_ENV !== 'production') {
    return mockTurn(input.userText);
  }

  const search = songHelperShouldSearch(input);
  try {
    return await generateSongHelperTurn({
      system: input.system,
      messages: input.messages,
      search,
    });
  } catch (error) {
    if (!search) throw error;
    console.error('[song-helper] search', error);
    return generateSongHelperTurn({
      system: input.system,
      messages: input.messages,
      search: false,
    });
  }
}

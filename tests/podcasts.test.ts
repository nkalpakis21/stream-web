import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { afterEach, describe, it } from 'node:test';
import {
  autoEpisodeTitle,
  cleanHostNames,
  formatDurationBadge,
  hostsSubtitle,
  isFormatForMode,
  nextPlaybackRate,
} from '../lib/podcasts/model';
import { podcastsEnabled, podcastsFallbackOn } from '../lib/podcasts/flags';
import { PODCAST_VOICES, cleanVoiceIds, defaultVoiceIds } from '../lib/podcasts/voices';
import { generatePodcastScript, parseGeneratedScript } from '../lib/server/podcastScript';
import { generateGeminiText } from '../lib/server/gemini';
import {
  encodePcmToMp3,
  ensureWav,
  isMp3FrameSync,
  pcmDurationSec,
  processPodcastAudio,
} from '../lib/server/podcastAudio';
import {
  GENERATE_FAILED,
  PLAY_EPISODE_FAILED,
  STUDIO_PODCASTS_EMPTY_BODY,
  TOPIC_PLACEHOLDER,
} from '../lib/podcasts/copy';
import {
  episodesForSeries,
  podcastSeriesCoverUrl,
  seriesEpisodeCountLabel,
  seriesStudioStatus,
  studioSeriesEpisodeCount,
} from '../lib/podcasts/studioView';

describe('podcasts v1 model', () => {
  it('keeps host counts tied to speaker mode', () => {
    assert.deepEqual(cleanHostNames('solo', ['Ada']), ['Ada']);
    assert.equal(cleanHostNames('solo', ['Ada', 'Bea']), null);
    assert.deepEqual(cleanHostNames('conversation', ['Ada', 'Bea']), ['Ada', 'Bea']);
  });

  it('accepts curated voices only', () => {
    assert.deepEqual(cleanVoiceIds('solo', ['Kore']), ['Kore']);
    assert.equal(cleanVoiceIds('conversation', ['Kore', 'Kore']), null);
    assert.deepEqual(defaultVoiceIds('conversation'), ['Kore', 'Puck']);
    assert.deepEqual(
      PODCAST_VOICES.map(voice => voice.id),
      ['Kore', 'Puck', 'Charon', 'Fenrir', 'Leda', 'Orus', 'Zephyr', 'Aoede']
    );
    assert.deepEqual(
      PODCAST_VOICES.map(voice => `${voice.label} · ${voice.blurb}`),
      [
        'Steady · Female',
        'Upbeat · Male',
        'Deep · Male',
        'Energetic · Male',
        'Youthful · Female',
        'Warm · Male',
        'Bright · Female',
        'Relaxed · Female',
      ]
    );
  });

  it('cycles playback rate and formats duration', () => {
    assert.equal(nextPlaybackRate(1), 1.25);
    assert.equal(nextPlaybackRate(2), 1);
    assert.equal(formatDurationBadge(272), '4:32');
    assert.equal(hostsSubtitle(['Ada', 'Bea']), 'Ada & Bea');
    assert.equal(autoEpisodeTitle('Night trains', 'After Hours'), 'Night trains');
    assert.equal(isFormatForMode('solo', 'interview'), false);
    assert.equal(isFormatForMode('conversation', 'interview'), true);
  });

  it('gates podcasts off in production unless the remote flag is true', () => {
    assert.equal(podcastsFallbackOn({ vercelEnv: 'production' }), false);
    assert.equal(podcastsFallbackOn({ vercelEnv: 'preview' }), true);
    assert.equal(podcastsEnabled(true, false), true);
    assert.equal(podcastsEnabled(false, true), false);
    assert.equal(podcastsEnabled(undefined, false), false);
  });

  it('parses a two-host script and wraps PCM as WAV', () => {
    const script = parseGeneratedScript(
      JSON.stringify({
        title: 'Night trains',
        turns: [
          { speaker: 'Ada', text: 'Welcome back.' },
          { speaker: 'Bea', text: 'Glad to be here.' },
        ],
      }),
      ['Ada', 'Bea'],
      'conversation'
    );
    assert.equal(script.title, 'Night trains');
    assert.equal(script.turns.length, 2);
    const wav = ensureWav(Buffer.alloc(16), 'audio/L16;rate=24000');
    assert.equal(wav.subarray(0, 4).toString('ascii'), 'RIFF');
  });

  it('encodes 24kHz mono PCM to playable MP3 and reports duration', async () => {
    const sampleRate = 24000;
    const seconds = 1.2;
    const samples = new Int16Array(Math.round(sampleRate * seconds));
    for (let i = 0; i < samples.length; i++) {
      samples[i] = Math.round(Math.sin((2 * Math.PI * 440 * i) / sampleRate) * 12000);
    }
    const pcm = Buffer.alloc(samples.length * 2);
    for (let i = 0; i < samples.length; i++) pcm.writeInt16LE(samples[i], i * 2);

    const mp3 = await encodePcmToMp3(samples, sampleRate);
    assert.equal(mp3.length > 0, true);
    assert.equal(isMp3FrameSync(mp3), true);
    assert.equal(pcmDurationSec(samples.length, sampleRate), seconds);

    const processed = await processPodcastAudio(pcm, 'audio/L16;rate=24000');
    assert.equal(processed.mp3.length > 0, true);
    assert.equal(isMp3FrameSync(processed.mp3), true);
    assert.equal(processed.durationSec, 1);

    const wavProcessed = await processPodcastAudio(
      ensureWav(pcm, 'audio/L16;rate=24000'),
      'audio/wav'
    );
    assert.equal(isMp3FrameSync(wavProcessed.mp3), true);
    assert.equal(wavProcessed.durationSec, 1);
  });

  it('never uses manager in customer copy', () => {
    for (const line of [GENERATE_FAILED, PLAY_EPISODE_FAILED, STUDIO_PODCASTS_EMPTY_BODY, TOPIC_PLACEHOLDER]) {
      assert.equal(/manager/i.test(line), false);
    }
    assert.equal(
      TOPIC_PLACEHOLDER,
      'Topic or prompt — the more detail, the better. Tell us what to cover, any key facts to include, and the tone or style you want.'
    );
  });

  it('keeps Podcast Studio series-first and hides lists while creating', () => {
    const hunting = { seriesId: 's1', status: 'ready' as const };
    const steelers = { seriesId: 's2', status: 'generating' as const };
    const failed = { seriesId: 's1', status: 'failed' as const };
    assert.deepEqual(episodesForSeries([hunting, steelers, failed], 's1'), [hunting, failed]);
    assert.equal(studioSeriesEpisodeCount('s1', [hunting, steelers, failed]), 2);
    assert.equal(seriesStudioStatus([hunting, steelers], 's2'), 'generating');
    assert.equal(seriesStudioStatus([hunting, failed], 's1'), 'failed');
    assert.equal(seriesStudioStatus([hunting], 's1'), null);
    assert.equal(seriesEpisodeCountLabel(1), '1 episode');
    assert.equal(seriesEpisodeCountLabel(2), '2 episodes');

    const tab = readFileSync('components/dashboard/PodcastsTab.tsx', 'utf8');
    assert.match(tab, /CreatePlusTile/);
    assert.match(tab, /NEW_EPISODE_TILE_TITLE/);
    assert.match(tab, /NEW_EPISODE_TILE_BODY/);
    assert.match(tab, /openSeriesId/);
    assert.match(tab, /episodesForSeries/);
    assert.match(tab, /seriesStudioStatus/);
    assert.match(tab, /creating \|\| openSeriesId/);
    assert.match(tab, /creating \|\| !openSeriesId/);
    assert.match(tab, /TOPIC_PLACEHOLDER/);
    assert.match(tab, /playPodcastEpisode/);
    assert.match(tab, /MoreHorizontal/);
    assert.match(tab, /pod-menu-delete/);
    assert.match(tab, /podcastSeriesCoverUrl/);
    assert.match(tab, /Pause/);
    assert.equal(tab.includes('>Play<'), false);
    assert.match(tab, /pod-menu-delete[\s\S]*Delete/);
    assert.equal(tab.includes('>Delete<'), false);
    assert.equal(
      podcastSeriesCoverUrl({ id: 's1', coverUrl: null }, [
        { seriesId: 's1', coverUrl: 'https://cdn.example/ep.jpg' },
      ]),
      'https://cdn.example/ep.jpg'
    );
    assert.equal(
      podcastSeriesCoverUrl({ id: 's1', coverUrl: 'https://cdn.example/series.jpg' }, [
        { seriesId: 's1', coverUrl: 'https://cdn.example/ep.jpg' },
      ]),
      'https://cdn.example/series.jpg'
    );
    assert.equal(tab.includes('{episodes.map(episode'), false);
    assert.match(tab, /seriesEpisodes\.map\(episode/);
    assert.equal(tab.includes('#C8F542'), false);
    assert.equal(/\bmanager\b/i.test(tab), false);
    assert.equal(tab.includes('AUTO_TITLE_PLACEHOLDER'), false);
    assert.equal(tab.includes('Auto-generated from topic'), false);
    assert.equal(tab.includes('setTitle'), false);
    assert.match(
      tab,
      /generatePodcastEpisode\(user, \{\n                seriesId: nextSeriesId,\n                topicPrompt: topic,/
    );
    const copy = readFileSync('lib/podcasts/copy.ts', 'utf8');
    assert.equal(copy.includes('AUTO_TITLE_PLACEHOLDER'), false);
    assert.equal(copy.includes('Auto-generated from topic'), false);
  });

  it('parses script JSON wrapped in prose or markdown fences', () => {
    const payload = {
      title: 'Night trains',
      turns: [
        { speaker: 'Ada', text: 'Welcome back.' },
        { speaker: 'Bea', text: 'Glad to be here.' },
      ],
    };
    const fenced = parseGeneratedScript(
      '```json\n' + JSON.stringify(payload) + '\n```',
      ['Ada', 'Bea'],
      'conversation'
    );
    assert.equal(fenced.title, 'Night trains');
    assert.equal(fenced.turns.length, 2);

    const prose = parseGeneratedScript(
      `Here is the episode script:\n${JSON.stringify(payload)}\nThanks.`,
      ['Ada', 'Bea'],
      'conversation'
    );
    assert.equal(prose.title, 'Night trains');
    assert.equal(prose.turns[0]?.text, 'Welcome back.');
  });
});

type GeminiRequestBody = {
  contents?: Array<{ parts?: Array<{ text?: string }> }>;
  tools?: unknown;
  generationConfig?: { responseMimeType?: string; temperature?: number };
};

function geminiJsonResponse(text: string, status = 200): Response {
  if (status !== 200) {
    return new Response(JSON.stringify({ error: { message: 'grounded call failed' } }), {
      status,
      headers: { 'content-type': 'application/json' },
    });
  }
  return new Response(
    JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }),
    { status: 200, headers: { 'content-type': 'application/json' } }
  );
}

function scriptJson(): string {
  return JSON.stringify({
    title: 'Night trains',
    turns: [
      { speaker: 'Ada', text: 'Welcome back.' },
      { speaker: 'Bea', text: 'Glad to be here.' },
    ],
  });
}

describe('podcast script Gemini grounding', { concurrency: false }, () => {
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.GEMINI_API_KEY;
  const originalWarn = console.warn;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    console.warn = originalWarn;
    if (originalKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = originalKey;
  });

  it('includes hidden real-time instructions and the formatted current date in the Gemini prompt', async () => {
    process.env.GEMINI_API_KEY = 'test-gemini-key';
    const seen: GeminiRequestBody[] = [];
    globalThis.fetch = (async (_url: RequestInfo | URL, init?: RequestInit) => {
      seen.push(JSON.parse(String(init?.body ?? '{}')) as GeminiRequestBody);
      return geminiJsonResponse(scriptJson());
    }) as typeof fetch;

    const topicPrompt = 'Yankees playoff race';
    const script = await generatePodcastScript({
      seriesTitle: 'After Hours',
      seriesDescription: 'Late sports talk',
      topicPrompt,
      speakerMode: 'conversation',
      hostNames: ['Ada', 'Bea'],
      format: 'banter',
      lengthPreset: '3min',
      now: new Date('2026-12-26T17:00:00.000Z'),
    });

    assert.equal(script.title, 'Night trains');
    assert.equal(seen.length, 1);
    const prompt = seen[0]?.contents?.[0]?.parts?.[0]?.text ?? '';
    assert.match(prompt, /Today's date: Saturday, December 26, 2026/);
    assert.match(prompt, /real-time or recent information is most relevant/i);
    assert.match(prompt, /Use Google Search to gather and verify the most current facts/);
    assert.match(prompt, /Never read URLs, markdown links, citation brackets like \[1\]/);
    assert.match(prompt, /Never fabricate recent scores, dates, or breaking events/);
    assert.match(prompt, /Episode topic \(user prompt\): Yankees playoff race/);
    assert.equal(prompt.includes(topicPrompt), true);
    assert.equal(script.scriptText.includes('Google Search'), false);
    assert.equal(script.scriptText.includes("Today's date"), false);
  });

  it('sends google_search tools without JSON mime type when grounding is enabled', async () => {
    process.env.GEMINI_API_KEY = 'test-gemini-key';
    const seen: GeminiRequestBody[] = [];
    globalThis.fetch = (async (_url: RequestInfo | URL, init?: RequestInit) => {
      seen.push(JSON.parse(String(init?.body ?? '{}')) as GeminiRequestBody);
      return geminiJsonResponse('{"ok":true}');
    }) as typeof fetch;

    const text = await generateGeminiText('Write JSON.', { useGoogleSearch: true });
    assert.equal(text, '{"ok":true}');
    assert.equal(seen.length, 1);
    assert.deepEqual(seen[0]?.tools, [{ google_search: {} }]);
    assert.equal(seen[0]?.generationConfig?.responseMimeType, undefined);
    assert.equal(seen[0]?.generationConfig?.temperature, 0.9);
  });

  it('keeps ungrounded JSON mime type when Google Search is not requested', async () => {
    process.env.GEMINI_API_KEY = 'test-gemini-key';
    const seen: GeminiRequestBody[] = [];
    globalThis.fetch = (async (_url: RequestInfo | URL, init?: RequestInit) => {
      seen.push(JSON.parse(String(init?.body ?? '{}')) as GeminiRequestBody);
      return geminiJsonResponse('{"ok":true}');
    }) as typeof fetch;

    await generateGeminiText('Write JSON.');
    assert.equal(seen.length, 1);
    assert.equal(seen[0]?.tools, undefined);
    assert.equal(seen[0]?.generationConfig?.responseMimeType, 'application/json');
    assert.equal(seen[0]?.generationConfig?.temperature, 0.9);
  });

  it('falls back silently to the ungrounded JSON call when the grounded HTTP call fails', async () => {
    process.env.GEMINI_API_KEY = 'test-gemini-key';
    const seen: GeminiRequestBody[] = [];
    const warnings: string[] = [];
    console.warn = (...args: unknown[]) => {
      warnings.push(args.map(String).join(' '));
    };
    globalThis.fetch = (async (_url: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as GeminiRequestBody;
      seen.push(body);
      if (body.tools) return geminiJsonResponse('', 500);
      return geminiJsonResponse(scriptJson());
    }) as typeof fetch;

    const script = await generatePodcastScript({
      seriesTitle: 'After Hours',
      seriesDescription: '',
      topicPrompt: 'Latest scores',
      speakerMode: 'conversation',
      hostNames: ['Ada', 'Bea'],
      format: 'banter',
      lengthPreset: '3min',
      now: new Date('2026-12-26T17:00:00.000Z'),
    });

    assert.equal(script.title, 'Night trains');
    assert.equal(seen.length, 2);
    assert.deepEqual(seen[0]?.tools, [{ google_search: {} }]);
    assert.equal(seen[0]?.generationConfig?.responseMimeType, undefined);
    assert.equal(seen[0]?.generationConfig?.temperature, 0.9);
    assert.equal(seen[1]?.tools, undefined);
    assert.equal(seen[1]?.generationConfig?.responseMimeType, 'application/json');
    assert.equal(seen[1]?.generationConfig?.temperature, 0.9);
    assert.equal(warnings.length > 0, true);
    assert.equal(warnings.join(' ').includes('test-gemini-key'), false);
  });

  it('falls back silently to the ungrounded JSON call when grounded text is not parseable JSON', async () => {
    process.env.GEMINI_API_KEY = 'test-gemini-key';
    const seen: GeminiRequestBody[] = [];
    globalThis.fetch = (async (_url: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as GeminiRequestBody;
      seen.push(body);
      if (body.tools) return geminiJsonResponse('Sorry, I could not format that as JSON.');
      return geminiJsonResponse(scriptJson());
    }) as typeof fetch;

    const script = await generatePodcastScript({
      seriesTitle: 'After Hours',
      seriesDescription: '',
      topicPrompt: 'Latest scores',
      speakerMode: 'conversation',
      hostNames: ['Ada', 'Bea'],
      format: 'banter',
      lengthPreset: '3min',
      now: new Date('2026-12-26T17:00:00.000Z'),
    });

    assert.equal(script.turns.length, 2);
    assert.equal(seen.length, 2);
    assert.deepEqual(seen[0]?.tools, [{ google_search: {} }]);
    assert.equal(seen[0]?.generationConfig?.temperature, 0.9);
    assert.equal(seen[1]?.tools, undefined);
    assert.equal(seen[1]?.generationConfig?.responseMimeType, 'application/json');
    assert.equal(seen[1]?.generationConfig?.temperature, 0.9);
  });
});

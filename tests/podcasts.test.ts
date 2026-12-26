import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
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
import { parseGeneratedScript } from '../lib/server/podcastScript';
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
} from '../lib/podcasts/copy';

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
    for (const line of [GENERATE_FAILED, PLAY_EPISODE_FAILED, STUDIO_PODCASTS_EMPTY_BODY]) {
      assert.equal(/manager/i.test(line), false);
    }
  });
});

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  MUSICGPT_DEFAULT_MODEL,
  buildMusicGptCreateBody,
  buildMusicGptInpaintForm,
  buildMusicGptRemixV2Body,
} from '../lib/ai/providers/musicgpt';
import { SONG_LYRICS_MAX, SONG_PROMPT_MAX } from '../lib/create/limits';
import { appendVocalStyle, composeVocalStyle, vocalStyleFromArtist } from '../lib/create/vocalStyle';
import { countTodaysEdits, dailyCapDecision, musicGptDailyCap, startOfUtcDayMs } from '../lib/server/musicgptAbuseCap';
import { isTransientMusicGptFailure, webhookFailureIsTransient } from '../lib/server/musicgptRetry';
import { parseEditRange } from '../lib/songs/songEdit';
import { toPlain } from '../lib/serialize/toPlain';

describe('MusicGPT v2 flow', () => {
  it('sends v7-pro with lyric timestamps and never a voice id', () => {
    const body = buildMusicGptCreateBody(
      { prompt: 'a night drive', lyrics: 'stay', music_style: 'soul', gender: 'female' },
      { version: 'v2' }
    );
    assert.equal(MUSICGPT_DEFAULT_MODEL, 'v7-pro');
    assert.equal(body.model, 'v7-pro');
    assert.equal(body.lyrics_timestamps, true);
    assert.equal('voice_id' in body, false);
  });

  it('raises prompt and lyrics caps to 1000 and 5000', () => {
    assert.equal(SONG_PROMPT_MAX, 1000);
    assert.equal(SONG_LYRICS_MAX, 5000);
  });

  it('composes open vocal style and reads a legacy preset as text', () => {
    const composed = composeVocalStyle({
      description: 'close and tired',
      gender: 'female',
      register: 'low',
      delivery: 'breathy',
    });
    assert.match(composed.styleText, /close and tired/);
    assert.match(composed.styleText, /female vocal/);
    assert.equal(composed.gender, 'female');
    assert.equal(vocalStyleFromArtist({ voiceSlug: 'calla' }), 'Calla: Bright and clear');
    assert.match(appendVocalStyle('soul', composed.styleText) ?? '', /close and tired/);
  });

  it('builds inpaint and remix v2 requests', () => {
    const form = buildMusicGptInpaintForm({
      audioUrl: 'https://firebasestorage.googleapis.com/v0/b/demo/o/song.mp3',
      replaceStartAt: 12,
      replaceEndAt: 20,
      prompt: 'brighter chorus',
      lyricsSectionToReplace: 'hold on',
    });
    assert.equal(form.get('num_outputs'), '1');
    assert.equal(form.get('replace_start_at'), '12');
    assert.equal(form.get('lyrics_timestamps'), 'true');
    const remix = buildMusicGptRemixV2Body({
      musicaiTaskId: 'task-1',
      musicaiConversionId: 'conv-1',
      prompt: 'darker and slower',
      idempotencyKey: 'remix-song-1',
    });
    assert.equal(remix.musicai_task_id, 'task-1');
    assert.equal(remix.musicai_conversion_id, 'conv-1');
    assert.equal(remix.lyrics_timestamps, true);
    assert.equal('upload_id' in remix, false);
  });

  it('caps a UTC day and retries only transient failures', () => {
    assert.equal(musicGptDailyCap(undefined), 20);
    assert.equal(musicGptDailyCap('8'), 8);
    assert.equal(dailyCapDecision(20, 20).ok, false);
    assert.equal(dailyCapDecision(19, 20).ok, true);
    const start = startOfUtcDayMs(Date.parse('2026-12-19T15:00:00Z'));
    assert.equal(start, Date.parse('2026-12-19T00:00:00Z'));
    assert.equal(
      countTodaysEdits(
        [
          { createdAt: start + 10, purpose: 'remix' },
          { createdAt: start - 10, purpose: 'inpaint' },
          { createdAt: start + 10, purpose: 'song' },
        ],
        start
      ),
      1
    );
    assert.equal(isTransientMusicGptFailure({ status: 503 }), true);
    assert.equal(isTransientMusicGptFailure({ status: 402 }), false);
    assert.equal(isTransientMusicGptFailure({ status: 403 }), false);
    assert.equal(webhookFailureIsTransient({ is_flagged: true }), false);
    assert.equal(webhookFailureIsTransient({ reason: 'upstream timeout' }), true);
    assert.deepEqual(parseEditRange(4, 12), { start: 4, end: 12 });
    assert.equal(parseEditRange(12, 4), null);
  });

  it('keeps server props plain', () => {
    const plain = toPlain({
      createdAt: { toMillis: () => 42 },
      nested: { updatedAt: { toDate: () => new Date(7) } },
    });
    assert.deepEqual(plain, { createdAt: 42, nested: { updatedAt: 7 } });
  });
});

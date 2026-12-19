import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import {
  NANO_BANANA_3_EDIT_MODEL,
  NANO_BANANA_3_MODEL,
  buildFalStillImageInput,
  isFluxFalModel,
} from '../lib/ai/falImage';
import { getFalFluxCoverModel } from '../lib/covers/config';
import {
  COVER_POSTER_SYSTEM_PROMPT,
  buildCoverPosterPrompt,
} from '../lib/covers/prompt';

function setEnv(name: string, value: string | undefined) {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}

describe('fal still-image payload', () => {
  it('defaults unset cover models to Nano Banana 3', () => {
    const previousT2i = process.env.FAL_FLUX_COVER_MODEL;
    const previousI2i = process.env.FAL_FLUX_COVER_I2I_MODEL;
    setEnv('FAL_FLUX_COVER_MODEL', undefined);
    setEnv('FAL_FLUX_COVER_I2I_MODEL', undefined);
    try {
      assert.equal(getFalFluxCoverModel(false), NANO_BANANA_3_MODEL);
      assert.equal(getFalFluxCoverModel(true), NANO_BANANA_3_EDIT_MODEL);
    } finally {
      setEnv('FAL_FLUX_COVER_MODEL', previousT2i);
      setEnv('FAL_FLUX_COVER_I2I_MODEL', previousI2i);
    }
  });

  it('maps Nano Banana 3 text-to-image and edit payloads', () => {
    assert.equal(isFluxFalModel(NANO_BANANA_3_MODEL), false);
    assert.deepEqual(
      buildFalStillImageInput({
        model: NANO_BANANA_3_MODEL,
        prompt: 'A rain-soaked rooftop at dawn.',
        systemPrompt: COVER_POSTER_SYSTEM_PROMPT,
        numImages: 1,
      }),
      {
        prompt: 'A rain-soaked rooftop at dawn.',
        aspect_ratio: '1:1',
        resolution: '1K',
        num_images: 1,
        output_format: 'jpeg',
        thinking_level: 'medium',
        safety_tolerance: '4',
        enable_web_search: true,
        enable_image_search: true,
        system_prompt: COVER_POSTER_SYSTEM_PROMPT,
      }
    );
    assert.deepEqual(
      buildFalStillImageInput({
        model: NANO_BANANA_3_EDIT_MODEL,
        prompt: 'Keep this face.',
        imageUrl: 'https://cdn.example/face.jpg',
        numImages: 4,
      }),
      {
        prompt: 'Keep this face.',
        aspect_ratio: '1:1',
        resolution: '1K',
        num_images: 4,
        output_format: 'jpeg',
        thinking_level: 'medium',
        safety_tolerance: '4',
        enable_web_search: true,
        enable_image_search: true,
        image_urls: ['https://cdn.example/face.jpg'],
      }
    );
  });

  it('lets a caller turn Nano Banana search flags off', () => {
    const payload = buildFalStillImageInput({
      model: NANO_BANANA_3_MODEL,
      prompt: 'A quiet kitchen.',
      numImages: 1,
      enableWebSearch: false,
      enableImageSearch: false,
    });
    assert.equal(payload.enable_web_search, false);
    assert.equal(payload.enable_image_search, false);
  });

  it('does not send a system prompt on artist look requests', () => {
    const looks = readFileSync('lib/ai/fal.ts', 'utf8');
    const artistLook = readFileSync('lib/ai/artistLook.ts', 'utf8');
    const lookCall = looks.slice(looks.indexOf('export async function generateArtistLooks'));
    const lookBody = lookCall.slice(0, lookCall.indexOf('export async function generateCoverPoster'));
    assert.equal(artistLook.includes('ARTIST_LOOK_SYSTEM_PROMPT'), false);
    assert.equal(lookBody.includes('systemPrompt'), false);
    assert.match(looks, /systemPrompt: input\.systemPrompt \?\? COVER_POSTER_SYSTEM_PROMPT/);
  });

  it('keeps the Flux payload when a Flux model id is configured', () => {
    assert.equal(isFluxFalModel('fal-ai/flux/dev'), true);
    assert.deepEqual(
      buildFalStillImageInput({
        model: 'fal-ai/flux/dev',
        prompt: 'Song scene.',
        systemPrompt: 'No text.',
        numImages: 1,
      }),
      {
        prompt: 'No text. Song scene.',
        image_size: 'square_hd',
        num_images: 1,
        output_format: 'jpeg',
      }
    );
    assert.deepEqual(
      buildFalStillImageInput({
        model: 'fal-ai/flux/dev/image-to-image',
        prompt: 'Song scene.',
        imageUrl: 'https://cdn.example/face.jpg',
        numImages: 1,
        fluxStrength: 0.65,
      }),
      {
        prompt: 'Song scene.',
        image_url: 'https://cdn.example/face.jpg',
        num_images: 1,
        strength: 0.65,
        output_format: 'jpeg',
      }
    );
  });
});

describe('cover poster prompt', () => {
  it('keeps each song specific and leaves shared rules in the system prompt', () => {
    const night = buildCoverPosterPrompt({
      artistName: 'Mira',
      title: 'Last Train Home',
      songPrompt: 'empty platform, late winter, one suitcase',
      lyrics: 'The last car leaves without me',
      lore: `A quiet singer from a port city. ${'Long biography detail. '.repeat(12)}`,
      moods: ['lonely'],
      genres: ['indie'],
    });
    const kitchen = buildCoverPosterPrompt({
      artistName: 'Mira',
      title: 'Salt on the Counter',
      songPrompt: 'a bright kitchen after an argument',
      lyrics: 'You left the radio on',
      moods: ['tender'],
    });

    assert.match(night, /Last Train Home/);
    assert.match(night, /empty platform/);
    assert.match(night, /The last car leaves without me/);
    assert.match(kitchen, /Salt on the Counter/);
    assert.match(kitchen, /bright kitchen/);
    assert.notEqual(night, kitchen);
    assert.equal(night.includes('A beach song is a beach scene'), false);
    assert.equal(night.includes('night-drive song is a night drive'), false);
    assert.equal(night.includes('No typography'), false);
    assert.match(COVER_POSTER_SYSTEM_PROMPT, /No typography/);
    assert.match(COVER_POSTER_SYSTEM_PROMPT, /sunset beach/);
    assert.equal(night.includes('Long biography detail. Long biography detail. Long biography detail.'), true);
    assert.equal((night.match(/Long biography detail/g) || []).length < 12, true);
  });
});

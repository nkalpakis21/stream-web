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
import { buildCoverPosterPrompt } from '../lib/covers/prompt';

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
      }
    );
    assert.deepEqual(
      buildFalStillImageInput({
        model: NANO_BANANA_3_EDIT_MODEL,
        prompt: 'Keep this face.',
        imageUrl: 'https://cdn.example/face.jpg',
        numImages: 1,
      }),
      {
        prompt: 'Keep this face.',
        aspect_ratio: '1:1',
        resolution: '1K',
        num_images: 1,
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

  it('does not send a system prompt on artist look or song cover requests', () => {
    const looks = readFileSync('lib/ai/fal.ts', 'utf8');
    const artistLook = readFileSync('lib/ai/artistLook.ts', 'utf8');
    const prompt = readFileSync('lib/covers/prompt.ts', 'utf8');
    const generate = readFileSync('lib/covers/generate.ts', 'utf8');
    const lookCall = looks.slice(looks.indexOf('export async function generateArtistLooks'));
    const lookBody = lookCall.slice(0, lookCall.indexOf('export async function generateCoverPoster'));
    const coverCall = looks.slice(looks.indexOf('export async function generateCoverPoster'));
    const coverBody = coverCall.slice(0, coverCall.indexOf('export async function generateCoverLoop'));
    assert.equal(artistLook.includes('ARTIST_LOOK_SYSTEM_PROMPT'), false);
    assert.equal(prompt.includes('COVER_POSTER_SYSTEM_PROMPT'), false);
    assert.equal(lookBody.includes('systemPrompt'), false);
    assert.equal(coverBody.includes('systemPrompt'), false);
    assert.equal(coverBody.includes('system_prompt'), false);
    assert.equal(generate.includes('systemPrompt'), false);
    assert.equal(generate.includes('COVER_POSTER_SYSTEM_PROMPT'), false);
    assert.match(looks, /export const ARTIST_LOOK_COUNT = 1/);
    assert.match(lookBody, /numImages: ARTIST_LOOK_COUNT/);
  });

  it('passes a valid artist avatar into cover edit and falls back without one', () => {
    const generate = readFileSync('lib/covers/generate.ts', 'utf8');
    const fal = readFileSync('lib/ai/fal.ts', 'utf8');
    assert.match(generate, /artist\?\.avatarURL/);
    assert.match(generate, /referenceImageUrl: \/\^https\?:\\\/\\\/\/i\.test\(lookUrl\) \? lookUrl : undefined/);
    assert.equal(generate.includes('artistName: artist?.name'), false);
    assert.equal(generate.includes('lore: artist?.lore'), false);
    assert.match(fal, /getFalFluxCoverModel\(Boolean\(referenceImageUrl\)\)/);
    assert.match(fal, /imageUrl: referenceImageUrl/);
    assert.match(fal, /\/\^https\?:\\\/\\\/\/i\.test\(trimmedReference\)/);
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
  it('keeps each song specific and omits artist name, lore, and influences', () => {
    const night = buildCoverPosterPrompt({
      artistName: 'Mira',
      title: 'Last Train Home',
      songPrompt: 'empty platform, late winter, one suitcase',
      lyrics: 'The last car leaves without me',
      lore: 'A quiet singer from a port city with a long biography.',
      moods: ['lonely'],
      genres: ['indie'],
      influences: ['should-not-appear-in-cover-prompt'],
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
    assert.equal(night.includes('should-not-appear-in-cover-prompt'), false);
    assert.equal(night.includes('Light artist context'), false);
    assert.equal(night.includes('Mira'), false);
    assert.equal(night.includes('quiet singer'), false);
    assert.equal(night.includes('figure may suggest'), false);
    assert.equal(kitchen.includes('Mira'), false);
  });

  it('clips song prompt and lyrics at the raised cover limits', () => {
    const prompt = buildCoverPosterPrompt({
      title: 'Clip Check',
      songPrompt: `PROMPTSTART ${'p'.repeat(1100)} PROMPTEND`,
      lyrics: `LYRICSTART ${'l'.repeat(5100)} LYRICEND`,
    });

    assert.match(prompt, /PROMPTSTART/);
    assert.equal(prompt.includes('PROMPTEND'), false);
    assert.match(prompt, /LYRICSTART/);
    assert.equal(prompt.includes('LYRICEND'), false);

    const kept = buildCoverPosterPrompt({
      title: 'Clip Check',
      songPrompt: `PROMPTSTART ${'p'.repeat(900)} PROMPTKEEP`,
      lyrics: `LYRICSTART ${'l'.repeat(4800)} LYRICKEEP`,
    });
    assert.match(kept, /PROMPTKEEP/);
    assert.match(kept, /LYRICKEEP/);
  });
});

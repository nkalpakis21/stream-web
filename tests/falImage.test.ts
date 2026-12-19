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
  COVER_NO_TEXT_INSTRUCTION,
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

  it('never passes an artist avatar into song cover generation', () => {
    const generate = readFileSync('lib/covers/generate.ts', 'utf8');
    const fal = readFileSync('lib/ai/fal.ts', 'utf8');
    assert.equal(generate.includes('referenceImageUrl'), false);
    assert.equal(generate.includes('avatarURL'), false);
    assert.equal(generate.includes('getArtistAdmin'), false);
    assert.equal(generate.includes('artistName: artist?.name'), false);
    assert.equal(generate.includes('lore: artist?.lore'), false);
    assert.equal(generate.includes('artist?.styleDNA?.genres'), false);
    assert.equal(generate.includes('artist?.styleDNA?.moods'), false);
    assert.equal(generate.includes('artist?.styleDNA?.influences'), false);
    assert.match(
      generate,
      /generateCoverPoster\(\{\s*prompt: buildCoverPosterPrompt\(promptInput\),\s*\}\)/
    );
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
  it('includes the song title, song prompt, and lyrics, with no artist info', () => {
    const promptSource = readFileSync('lib/covers/prompt.ts', 'utf8');
    const generateSource = readFileSync('lib/covers/generate.ts', 'utf8');
    const night = buildCoverPosterPrompt({
      title: 'Last Train Home',
      songPrompt: 'empty platform, late winter, one suitcase',
      lyrics: 'The last car leaves without me',
    });
    const kitchen = buildCoverPosterPrompt({
      title: 'Salt on the Counter',
      songPrompt: 'a bright kitchen after an argument',
      lyrics: 'You left the radio on',
    });

    assert.equal(
      night,
      `Square album cover artwork inspired by the song "Last Train Home". Use the song title, song prompt, and lyrics only as visual and mood inspiration. empty platform, late winter, one suitcase The last car leaves without me ${COVER_NO_TEXT_INSTRUCTION}`
    );
    assert.equal(
      kitchen,
      `Square album cover artwork inspired by the song "Salt on the Counter". Use the song title, song prompt, and lyrics only as visual and mood inspiration. a bright kitchen after an argument You left the radio on ${COVER_NO_TEXT_INSTRUCTION}`
    );
    assert.match(night, /Square album cover artwork inspired by the song "Last Train Home"/);
    assert.match(night, /empty platform/);
    assert.match(night, /The last car leaves without me/);
    assert.match(kitchen, /Square album cover artwork inspired by the song "Salt on the Counter"/);
    assert.match(kitchen, /bright kitchen/);
    assert.match(kitchen, /You left the radio on/);
    assert.equal(night.includes(COVER_NO_TEXT_INSTRUCTION), true);
    assert.equal(kitchen.includes(COVER_NO_TEXT_INSTRUCTION), true);
    assert.match(night, /NO text of any kind/);
    assert.match(night, /no text, words, letters, numbers, titles, subtitles, banners, badges, logos, or watermarks/);
    assert.equal(night.includes('Album poster for the song'), false);
    assert.equal(kitchen.includes('Album poster for the song'), false);
    assert.notEqual(night, kitchen);
    assert.equal(night.includes('Mood:'), false);
    assert.equal(night.includes('Sound:'), false);
    assert.equal(night.includes('A beach song is a beach scene'), false);
    assert.equal(night.includes('night-drive song is a night drive'), false);
    assert.equal(night.includes('Light artist context'), false);
    assert.equal(night.includes('figure may suggest'), false);
    assert.equal(promptSource.includes('artistName'), false);
    assert.equal(/\blore\b/.test(promptSource), false);
    assert.equal(/\bgenres\b/.test(promptSource), false);
    assert.equal(/\bmoods\b/.test(promptSource), false);
    assert.equal(/\binfluences\b/.test(promptSource), false);
    assert.equal(generateSource.includes('artistName'), false);
    assert.equal(/\blore\b/.test(generateSource), false);
    assert.equal(generateSource.includes('styleDNA'), false);
    assert.equal(/\bgenres\b/.test(generateSource), false);
    assert.equal(/\bmoods\b/.test(generateSource), false);
    assert.equal(/\binfluences\b/.test(generateSource), false);
    assert.equal(generateSource.includes('referenceImageUrl'), false);
    assert.equal(generateSource.includes('avatarURL'), false);
  });

  it('keeps the song title when prompt and lyrics are empty', () => {
    assert.equal(
      buildCoverPosterPrompt({ title: 'Last Train Home' }),
      `Square album cover artwork inspired by the song "Last Train Home". Use the song title, song prompt, and lyrics only as visual and mood inspiration. ${COVER_NO_TEXT_INSTRUCTION}`
    );
    assert.equal(
      buildCoverPosterPrompt({}),
      `Square album cover artwork inspired by the song "Untitled". Use the song title, song prompt, and lyrics only as visual and mood inspiration. ${COVER_NO_TEXT_INSTRUCTION}`
    );
    assert.equal(
      buildCoverPosterPrompt({ title: '   ', songPrompt: '  ', lyrics: '' }),
      `Square album cover artwork inspired by the song "Untitled". Use the song title, song prompt, and lyrics only as visual and mood inspiration. ${COVER_NO_TEXT_INSTRUCTION}`
    );
    assert.equal(
      buildCoverPosterPrompt({
        title: 'Only Lyrics',
        lyrics: 'You left the radio on',
      }),
      `Square album cover artwork inspired by the song "Only Lyrics". Use the song title, song prompt, and lyrics only as visual and mood inspiration. You left the radio on ${COVER_NO_TEXT_INSTRUCTION}`
    );
  });

  it('clips song prompt and lyrics at the raised cover limits', () => {
    const prompt = buildCoverPosterPrompt({
      title: 'Clip Check',
      songPrompt: `PROMPTSTART ${'p'.repeat(1100)} PROMPTEND`,
      lyrics: `LYRICSTART ${'l'.repeat(5100)} LYRICEND`,
    });

    assert.match(prompt, /Square album cover artwork inspired by the song "Clip Check"\./);
    assert.equal(prompt.includes(COVER_NO_TEXT_INSTRUCTION), true);
    assert.equal(prompt.includes('Album poster for the song'), false);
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

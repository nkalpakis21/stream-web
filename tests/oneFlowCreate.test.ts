import './render-setup';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement, createRef } from 'react';
import { describe, it } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { CreateFlowView } from '../components/create/CreateFlowView';
import {
  artistNameError,
  artistNameIssue,
  GENERATE_LOOK_ERROR,
  LOOK_PROMPT_LABEL,
  canSubmitCreate,
  lookPromptMissing,
  parseCreateDraft,
  submittedFace,
  titleFromPrompt,
} from '../lib/create/oneFlow';
import { legacyArtistCreateHref, studioHrefFromCreateSearch } from '../lib/create/paths';
import { elapsedMsSinceSubmit, firstSongReadyProps } from '../lib/server/songReady';
import {
  SONG_READY_BODY,
  expoUnregisteredTokens,
  isExpoPushToken,
  notifyOwnerSongReady,
  pushTokenDocId,
  setSongReadyPushForTests,
  songReadyMessageText,
  songReadyPushMessages,
} from '../lib/server/expoPush';

describe('one-flow create helpers', () => {
  it('titles a song from the prompt and validates the name', () => {
    assert.equal(titleFromPrompt('a midnight soul song about leaving the city.'), 'A Midnight Soul Song About Leaving');
    assert.equal(titleFromPrompt('   '), 'New song');
    assert.equal(artistNameIssue(''), 'empty');
    assert.equal(artistNameIssue('J'), 'length');
    assert.equal(artistNameIssue('Jimmy'), null);
    assert.equal(artistNameIssue('a'.repeat(51)), 'length');
    assert.equal(artistNameIssue('a'.repeat(50)), null);
    assert.equal(artistNameIssue('Jimmy!'), 'charset');
    assert.equal(artistNameError('length', false), 'Use 2 to 50 characters.');
    assert.equal(artistNameError('charset', false), 'Use letters, numbers, spaces, hyphens, or underscores.');
    assert.equal(artistNameError(null, true), 'That name is taken.');
    assert.equal(canSubmitCreate('Jimmy'), true);
    assert.equal(canSubmitCreate('J'), false);
    assert.equal(canSubmitCreate('  '), false);
    assert.equal(LOOK_PROMPT_LABEL, 'Artist look and feel');
    assert.equal(GENERATE_LOOK_ERROR, 'Enter an artist look and feel before generating a photo.');
    assert.equal(lookPromptMissing(''), true);
    assert.equal(lookPromptMissing('   '), true);
    assert.equal(lookPromptMissing('Silver hair, neon jacket'), false);
  });

  it('keeps create disabled for an empty name or a taken name', () => {
    const ready = (name: string, nameTaken: boolean) => canSubmitCreate(name) && !nameTaken;
    assert.equal(ready('', false), false);
    assert.equal(ready('J', false), false);
    assert.equal(ready('Jimmy', true), false);
    assert.equal(ready('Jimmy', false), true);
    const source = readFileSync(new URL('../components/create/OneFlowCreate.tsx', import.meta.url), 'utf8');
    const view = readFileSync(new URL('../components/create/CreateFlowView.tsx', import.meta.url), 'utf8');
    assert.match(source, /canSubmitCreate\(draft\.name\) && !nameTaken/);
    assert.match(source, /lore: ''/);
    assert.match(source, /vocalIdentity: null/);
    assert.equal(source.includes('createSong'), false);
    assert.equal(source.includes('runSongCreateAttempt'), false);
    assert.equal(source.includes('voiceSlug != null'), false);
    assert.equal(view.includes('First song'), false);
    assert.equal(view.includes('Vocal style'), false);
    assert.equal(view.includes('SongCustomizePanel'), false);
    assert.equal(view.includes('SongCreatePreview'), false);
    const coinCss = readFileSync(new URL('../components/artists/launch-coin.css', import.meta.url), 'utf8');
    assert.match(coinCss, /\.create-coin-title[\s\S]*gap:\s*8px/);
    assert.match(source, /variant="create"/);
  });

  it('records generate while a look is still running, and none for a skip', () => {
    assert.equal(
      submittedFace({ method: null, hasUrl: false, generateInFlight: true, uploadInFlight: false }),
      'generate'
    );
    assert.equal(
      submittedFace({ method: 'upload', hasUrl: true, generateInFlight: false, uploadInFlight: false }),
      'upload'
    );
    assert.equal(
      submittedFace({ method: null, hasUrl: false, generateInFlight: false, uploadInFlight: false }),
      'none'
    );
    const draft = parseCreateDraft({
      name: 'Jimmy',
      prompt: 'rain',
      faceUrl: 'https://cdn.example/face.jpg',
      faceMethod: 'generate',
      faceUrlBlob: 'blob:local',
    });
    assert.equal(draft.faceUrl, 'https://cdn.example/face.jpg');
    assert.equal(draft.faceMethod, 'generate');
    assert.equal(parseCreateDraft({ faceUrl: 'not a url' }).faceUrl, null);
  });

  it('measures elapsedMs from the submit timestamp', () => {
    const start = 1_000;
    assert.equal(elapsedMsSinceSubmit({ toMillis: () => start }, start + 4500), 4500);
    assert.equal(elapsedMsSinceSubmit(null, start), null);
    assert.equal(elapsedMsSinceSubmit(start, start - 1), null);
    assert.deepEqual(
      firstSongReadyProps(
        { id: 'song-1', artistId: 'artist-1', createSubmittedAt: start },
        'task-1',
        start + 900
      ),
      { songId: 'song-1', taskId: 'task-1', artistId: 'artist-1', elapsedMs: 900 }
    );
  });

  it('builds an Expo song-ready payload with the exact data keys', () => {
    const token = 'ExponentPushToken[abc12345]';
    assert.equal(isExpoPushToken(token), true);
    assert.equal(isExpoPushToken('plain'), false);
    assert.equal(pushTokenDocId(token), pushTokenDocId(token));
    assert.notEqual(pushTokenDocId(token), pushTokenDocId(`${token}x`));
    assert.equal(songReadyMessageText('Midnight Drive'), 'Midnight Drive is ready');
    const [message] = songReadyPushMessages([token, 'nope'], {
      title: 'Midnight Drive',
      songId: 'song-1',
      artistId: 'artist-1',
    });
    assert.equal(message?.to, token);
    assert.equal(message?.title, 'Midnight Drive is ready');
    assert.equal(message?.body, SONG_READY_BODY);
    assert.equal(message?.body, 'Tap to play');
    assert.deepEqual(message?.data, { type: 'song_ready', songId: 'song-1', artistId: 'artist-1' });
    assert.deepEqual(Object.keys(message?.data ?? {}).sort(), ['artistId', 'songId', 'type']);
  });

  it('drops only tokens Expo reports as DeviceNotRegistered', async () => {
    const stale = 'ExponentPushToken[stale1234]';
    const live = 'ExponentPushToken[live12345]';
    const deleted: string[] = [];
    setSongReadyPushForTests({
      tokens: async () => [stale, live],
      send: async () => ({
        data: [
          { status: 'error', details: { error: 'DeviceNotRegistered' } },
          { status: 'ok', id: 'ticket-1' },
        ],
      }),
      deleteToken: async (_uid, token) => {
        deleted.push(token);
      },
    });
    notifyOwnerSongReady({
      ownerId: 'alice',
      title: 'Midnight Drive',
      songId: 'song-1',
      artistId: 'artist-1',
    });
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.deepEqual(deleted, [stale]);
    assert.deepEqual(
      expoUnregisteredTokens(
        [{ to: stale }, { to: live }],
        { data: [{ status: 'error', details: { error: 'MessageRateExceeded' } }, { status: 'ok' }] }
      ),
      []
    );
    setSongReadyPushForTests(null);
  });
});

describe('create screen', () => {
  it('renders the face, name, and ice submit button without lime', () => {
    const html = renderToStaticMarkup(
      createElement(CreateFlowView, {
        name: 'Jimmy',
        onNameChange: () => {},
        nameError: 'That name is taken.',
        lookPrompt: '',
        onLookPromptChange: () => {},
        faceUrl: null,
        framingSrc: null,
        onPickFile: () => {},
        onUsePhoto: () => {},
        onCancelFrame: () => {},
        onGenerate: () => {},
        generating: false,
        uploading: false,
        looks: [],
        onSkip: () => {},
        faceError: null,
        coin: createElement('p', null, 'Launch a coin (optional)'),
        coinError: null,
        submitError: null,
        canSubmit: false,
        submitting: false,
        onSubmit: () => {},
        fileInputRef: createRef<HTMLInputElement>(),
      })
    );
    assert.match(html, /data-face-initials/);
    assert.match(html, />J</);
    assert.doesNotMatch(html, />JI</);
    assert.match(html, /Upload Photo/);
    assert.match(html, /AI Photo/);
    assert.doesNotMatch(html, />Upload photo</);
    assert.ok(html.indexOf('htmlFor="artist-name"') < html.indexOf('Upload Photo'));
    assert.ok(html.indexOf('artist-name') < html.indexOf('Upload Photo'));
    assert.doesNotMatch(html, /Artist look and feel/);
    assert.doesNotMatch(html, /Look prompt/);
    assert.doesNotMatch(html, /Generate AI photo/);
    assert.match(html, /aria-expanded="false"/);
    const view = readFileSync(new URL('../components/create/CreateFlowView.tsx', import.meta.url), 'utf8');
    assert.match(view, /fileInputRef\.current\?\.click\(\)/);
    assert.match(view, /setAiOpen\(false\)/);
    assert.equal(view.includes('Upload photo'), false);
    assert.doesNotMatch(html, /First song/);
    assert.doesNotMatch(html, /Vocal style/);
    assert.doesNotMatch(html, /Late night/);
    assert.match(html, /border-\[#2A2A38\]/);
    assert.equal((html.match(/That name is taken/g) || []).length, 1);
    assert.match(html, /rounded-\[12px\]/);
    assert.match(html, /rounded-full/);
    assert.match(html, /h-12/);
    assert.match(html, /h-\[52px\]/);
    assert.match(html, /#E8E6F2/);
    assert.match(html, /#0A0A10/);
    assert.match(html, /#14141C/);
    assert.match(html, /Create artist/);
    assert.match(html, /Generate artist/);
    assert.match(html, /text-logo/);
    assert.doesNotMatch(html, />Create artist<\/button>/);
    assert.match(html, /Name your artist. A face is optional./);
    assert.match(html, /disabled/);
    assert.match(html, /That name is taken/);
    assert.match(html, /Launch a coin \(optional\)/);
    assert.match(html, /max-w-\[680px\]/);
    assert.match(html, /h-\[128px\]/);
    assert.doesNotMatch(html, /md:grid-cols-\[220px_minmax\(0,1fr\)\]/);
    assert.doesNotMatch(html, /#C8F542/);
    assert.doesNotMatch(html, /lime/);

    const empty = renderToStaticMarkup(
      createElement(CreateFlowView, {
        name: '',
        onNameChange: () => {},
        nameError: null,
        lookPrompt: '',
        onLookPromptChange: () => {},
        faceUrl: null,
        framingSrc: null,
        onPickFile: () => {},
        onUsePhoto: () => {},
        onCancelFrame: () => {},
        onGenerate: () => {},
        generating: true,
        uploading: false,
        looks: [],
        onSkip: () => {},
        faceError: null,
        coin: null,
        coinError: null,
        submitError: null,
        canSubmit: false,
        submitting: false,
        onSubmit: () => {},
        fileInputRef: createRef<HTMLInputElement>(),
      })
    );
    assert.match(empty, /data-face-placeholder/);
    assert.doesNotMatch(empty, /data-face-initials/);
    assert.match(empty, /Artist look and feel/);
    assert.doesNotMatch(empty, /Look prompt, optional/);
    const source = readFileSync(new URL('../components/create/OneFlowCreate.tsx', import.meta.url), 'utf8');
    assert.match(source, /variant="create"/);
    assert.match(source, /lookPromptMissing\(draft\.lookPrompt\)/);
    assert.match(source, /GENERATE_LOOK_ERROR/);
    const generateAt = source.indexOf('const onGenerate');
    assert.ok(source.indexOf('GENERATE_NAME_ERROR', generateAt) < source.indexOf('GENERATE_LOOK_ERROR', generateAt));
    assert.equal(canSubmitCreate('Jimmy'), true);
    assert.match(empty, /Generating…/);
    assert.match(empty, /aria-expanded="true"/);
    assert.doesNotMatch(empty, /data-look-grid/);
    assert.doesNotMatch(empty, /data-look-skeleton/);
    assert.doesNotMatch(empty, /Select look/);
    assert.match(empty, /data-face-busy="true"/);
    assert.match(empty, /rounded-\[12px\]/);
    assert.match(source, /applyGeneratedLook\(generated, uid\)/);
    assert.match(source, /patch\(\{ faceUrl: url, faceMethod: 'generate' \}\)/);
    assert.equal(source.includes('onPickLook'), false);
    assert.equal(view.includes('data-look-grid'), false);

    const generated = renderToStaticMarkup(
      createElement(CreateFlowView, {
        name: 'Jimmy',
        onNameChange: () => {},
        nameError: null,
        lookPrompt: 'Silver hair, neon jacket',
        onLookPromptChange: () => {},
        faceUrl: 'https://cdn.example/look.jpg',
        framingSrc: null,
        onPickFile: () => {},
        onUsePhoto: () => {},
        onCancelFrame: () => {},
        onGenerate: () => {},
        generating: false,
        uploading: false,
        looks: ['https://cdn.example/look.jpg'],
        onSkip: () => {},
        faceError: null,
        coin: null,
        coinError: null,
        submitError: null,
        canSubmit: true,
        submitting: false,
        onSubmit: () => {},
        fileInputRef: createRef<HTMLInputElement>(),
      })
    );
    assert.match(generated, /src="https:\/\/cdn.example\/look.jpg"/);
    assert.equal((generated.match(/cdn\.example\/look\.jpg/g) || []).length, 1);
    assert.doesNotMatch(generated, /data-look-grid/);
    assert.doesNotMatch(generated, /Select look/);
    assert.doesNotMatch(generated, /Use initials/);
    assert.match(generated, /aria-label="Remove photo"/);
    assert.match(generated, /×/);
    assert.doesNotMatch(html, /Remove photo/);
    assert.doesNotMatch(empty, /Remove photo/);

    const uploading = renderToStaticMarkup(
      createElement(CreateFlowView, {
        name: 'Jimmy',
        onNameChange: () => {},
        nameError: null,
        lookPrompt: '',
        onLookPromptChange: () => {},
        faceUrl: null,
        framingSrc: 'data:image/gif;base64,R0lGODlhAQABAAAAACwAAAAAAQABAAA=',
        onPickFile: () => {},
        onUsePhoto: () => {},
        onCancelFrame: () => {},
        onGenerate: () => {},
        generating: false,
        uploading: true,
        looks: [],
        onSkip: () => {},
        faceError: null,
        coin: null,
        coinError: null,
        submitError: null,
        canSubmit: true,
        submitting: false,
        onSubmit: () => {},
        fileInputRef: createRef<HTMLInputElement>(),
      })
    );
    assert.match(uploading, /Uploading…/);
    assert.match(uploading, /Upload Photo/);
    assert.match(uploading, /data-face-busy="true"/);
    assert.match(uploading, /opacity-40/);
    assert.doesNotMatch(uploading, />Use photo</);
  });
});

describe('legacy create routes', () => {
  it('sends the old artist form to /create and keeps extra query params', () => {
    assert.equal(legacyArtistCreateHref('tab=artists&new=1'), '/create?step=artist');
    assert.equal(legacyArtistCreateHref('tab=artists&new=1&ref=home'), '/create?ref=home&step=artist');
    assert.equal(legacyArtistCreateHref('tab=songs&new=1'), null);
    assert.equal(studioHrefFromCreateSearch('step=artist'), '/create?step=artist');
    assert.equal(
      studioHrefFromCreateSearch('step=song&artistId=abc'),
      '/dashboard?tab=songs&new=1&artistId=abc'
    );
  });
});

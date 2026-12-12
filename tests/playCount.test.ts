import './firebase-client-env';
import './render-setup';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { formatPlayCount, playCountAriaLabel } from '../lib/format/playCount';
import { createPlayCountGate, playIncrementBody } from '../lib/utils/playTracking';
import { ArtistLinePlayCount, PlayCount } from '../components/songs/PlayCount';
import { HeatTape } from '../components/homepage/HeatTape';
import { SongPlayerStaticProvider } from '../components/songs/SongPlayerProvider';

describe('formatPlayCount', () => {
  it('hides zero and missing values', () => {
    assert.equal(formatPlayCount(0), null);
    assert.equal(formatPlayCount(-3), null);
    assert.equal(formatPlayCount(Number.NaN), null);
    assert.equal(formatPlayCount(null), null);
    assert.equal(formatPlayCount(undefined), null);
  });

  it('shows the exact number below 1,000', () => {
    assert.equal(formatPlayCount(1), '1');
    assert.equal(formatPlayCount(842), '842');
    assert.equal(formatPlayCount(999), '999');
  });

  it('compacts from 1,000 and drops a trailing .0', () => {
    assert.equal(formatPlayCount(1000), '1K');
    assert.equal(formatPlayCount(1049), '1K');
    assert.equal(formatPlayCount(1200), '1.2K');
    assert.equal(formatPlayCount(1050), '1.1K');
    assert.equal(formatPlayCount(9960), '10K');
    assert.equal(formatPlayCount(12000), '12K');
    assert.equal(formatPlayCount(340000), '340K');
    assert.equal(formatPlayCount(1_200_000), '1.2M');
    assert.equal(formatPlayCount(10_000_000), '10M');
    assert.equal(formatPlayCount(999_500), '1M');
  });

  it('reads the full number in the accessible name', () => {
    assert.equal(playCountAriaLabel(1200), '1,200 plays');
    assert.equal(playCountAriaLabel(842), '842 plays');
    assert.equal(playCountAriaLabel(1), '1 plays');
  });
});

describe('play count request', () => {
  it('is the one increment body with source web', () => {
    assert.deepEqual(playIncrementBody(false), {
      playCount: 'increment',
      source: 'web',
      background: false,
    });
    assert.deepEqual(playIncrementBody(true), {
      playCount: 'increment',
      source: 'web',
      background: true,
    });
  });

  it('counts one gesture once and still counts the next song', () => {
    const gate = createPlayCountGate(500);
    assert.equal(gate.claim('a', 'https://a', 1_000), true);
    assert.equal(gate.claim('a', 'https://a', 1_200), false);
    assert.equal(gate.claim('b', 'https://b', 1_200), true);
    assert.equal(gate.claim('a', 'https://a', 1_600), true);
    assert.equal(gate.claim('a', 'https://a', 1_700, true), true);
    gate.reset();
    assert.equal(gate.claim('a', 'https://a', 1_700), true);
  });
});

describe('play count mark', () => {
  it('renders the triangle and short number, and hides zero', () => {
    const shown = renderToStaticMarkup(createElement(PlayCount, { count: 1200, align: 'end' }));
    assert.match(shown, /aria-label="1,200 plays"/);
    assert.match(shown, /1\.2K/);
    assert.equal(shown.includes('aria-label="0 plays"'), false);
    assert.equal(shown.includes('>0<'), false);
    assert.match(shown, /play-count-glyph/);
    assert.match(shown, /width="10"/);
    const hidden = renderToStaticMarkup(createElement(PlayCount, { count: 0 }));
    assert.equal(hidden, '');
    const missing = renderToStaticMarkup(createElement(PlayCount, { count: null }));
    assert.equal(missing, '');
  });

  it('says plays under the artist on the full player', () => {
    const html = renderToStaticMarkup(createElement(PlayCount, { count: 1200, variant: 'sentence' }));
    assert.match(html, /1\.2K plays/);
    assert.match(html, /aria-label="1,200 plays"/);
    assert.match(html, /play-count-sentence/);
  });

  it('puts the dot and count on the artist line without a chip', () => {
    const html = renderToStaticMarkup(createElement(ArtistLinePlayCount, { count: 1200 }));
    assert.match(html, /play-count-sep/);
    assert.match(html, /·/);
    assert.match(html, /1\.2K/);
    assert.equal(html.includes('1.2K plays'), false);
    const css = readFileSync('components/songs/play-count.css', 'utf8');
    assert.match(css, /font-size:\s*12px/);
    assert.match(css, /font-variant-numeric:\s*tabular-nums/);
    assert.match(css, /color:\s*#8b8896/i);
    assert.match(css, /width:\s*10px/);
    assert.match(css, /height:\s*10px/);
    assert.equal(/#c8f542|lime/i.test(css), false);
    assert.equal(/border-radius/.test(css), false);
    assert.match(css, /\.play-count-artist[\s\S]*flex-shrink:\s*0/);
    assert.match(css, /\.song-listing-count[\s\S]*margin-left:\s*auto/);
  });
});

describe('play entry points', () => {
  const quiet = [
    'components/homepage/HeatTape.tsx',
    'components/homepage/HomeListenShell.tsx',
    'components/songs/PlayableArt.tsx',
    'components/songs/SongStage.tsx',
    'components/songs/SongPlayCardClient.tsx',
    'components/player/ListenPlayer.tsx',
    'components/songs/SpotifyPlayer.tsx',
  ];

  it('counts from the player once, not from each button', () => {
    const provider = readFileSync('components/songs/SongPlayerProvider.tsx', 'utf8');
    assert.match(provider, /void trackPlay\(/);
    assert.match(provider, /source: 'web'|playIncrementBody|trackPlay/);
    const starts = provider.match(/countStarted\(/g) || [];
    assert.equal(starts.length >= 3, true);
    for (const file of quiet) {
      const source = readFileSync(file, 'utf8');
      assert.equal(source.includes('trackPlay'), false, file);
      assert.equal(source.includes('createDebouncedPlayTracker'), false, file);
    }
    const tracking = readFileSync('lib/utils/playTracking.ts', 'utf8');
    assert.match(tracking, /source: 'web'/);
    assert.match(tracking, /playCount: 'increment'/);
    assert.match(tracking, /background/);
    assert.equal(tracking.includes('sessionStorage'), false);
  });

  it('keeps the heat artist name shrinkable and the count fixed', () => {
    const css = readFileSync('components/homepage/heat.css', 'utf8');
    assert.match(css, /\.heat-artist\s*\{[^}]*min-width:\s*0/s);
    assert.match(css, /\.heat-artist\s*\{[^}]*flex:\s*0 1 auto/s);
    const html = renderToStaticMarkup(
      createElement(
        SongPlayerStaticProvider,
        null,
        createElement(HeatTape, {
          tracks: [
            {
              id: 'song-1',
              title: 'Night Bus',
              artistName: 'Kettle',
              artistId: 'artist-1',
              artistLinkable: true,
              cover: {
                albumCoverPath: null,
                albumCoverThumbnail: null,
                coverPosterUrl: null,
                coverVideoUrl: null,
                coverMotionStatus: null,
              },
              coin: null,
              playCount: 1200,
            },
          ],
        })
      )
    );
    assert.match(html, /Kettle/);
    assert.match(html, /1\.2K/);
    assert.match(html, /aria-label="1,200 plays"/);
    assert.equal(html.includes('aria-label="0 plays"'), false);
    assert.equal(html.includes('playsBySource'), false);
  });

  it('does not paint a count on the mini player', () => {
    const listen = readFileSync('components/player/ListenPlayer.tsx', 'utf8');
    const studio = readFileSync('components/songs/SpotifyPlayer.tsx', 'utf8');
    assert.equal(listen.includes('PlayCount'), false);
    assert.equal(listen.includes('formatPlayCount'), false);
    assert.equal(studio.includes('PlayCount'), false);
    assert.equal(studio.includes('formatPlayCount'), false);
  });
});

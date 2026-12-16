import './firebase-client-env';
import './render-setup';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { formatPlayCount, playCountAriaLabel } from '../lib/format/playCount';
import {
  createAudiblePlayCounter,
  createPlayCountGate,
  playIncrementBody,
  shouldArmPlay,
  shouldStartVersion,
} from '../lib/utils/playTracking';
import { ArtistLinePlayCount, PlayCount } from '../components/songs/PlayCount';
import { HeatTape } from '../components/homepage/HeatTape';
import { DiscoverSongCard } from '../components/discover/DiscoverSongCard';
import { SongCard } from '../components/songs/SongCard';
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
    assert.equal(formatPlayCount(0.5), null);
    assert.equal(formatPlayCount(0.9), null);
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
    assert.equal(playCountAriaLabel(2), '2 plays');
    assert.equal(playCountAriaLabel(1), '1 play');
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

  it('counts the first playing event, not a failed load or a blocked autoplay', () => {
    const url = 'https://cdn.example/song.mp3';
    const broken = 'https://cdn.example/missing.mp3';
    const counter = createAudiblePlayCounter();

    counter.arm('song-1', broken);
    assert.equal(counter.fail(), false);
    assert.equal(counter.playing(broken, 1_000), null);

    counter.arm('song-1', url);
    assert.equal(counter.block(), false);
    assert.equal(counter.playing(url, 1_100), null);

    counter.arm('song-1', url);
    assert.deepEqual(counter.playing(url, 2_000), { songId: 'song-1', audioUrl: url });
    assert.equal(counter.playing(url, 9_000), null);

    counter.arm('song-1', url, true);
    assert.deepEqual(counter.playing(url, 9_100), { songId: 'song-1', audioUrl: url });

    counter.arm('song-2', 'https://cdn.example/next.mp3');
    assert.deepEqual(counter.playing('https://cdn.example/next.mp3', 9_200), {
      songId: 'song-2',
      audioUrl: 'https://cdn.example/next.mp3',
    });
  });

  it('does not count a song-page version chip tapped while that audio is already playing', () => {
    const url = 'https://cdn.example/version-a.mp3';
    const other = 'https://cdn.example/version-b.mp3';
    const playing = {
      songId: 'song-1',
      audioUrl: url,
      isPlaying: true,
      currentSongId: 'song-1',
      currentAudioUrl: url,
    };
    assert.equal(shouldArmPlay(playing), false);
    const counter = createAudiblePlayCounter();
    if (shouldArmPlay(playing)) counter.arm(playing.songId, playing.audioUrl);
    assert.equal(counter.playing(url, 5_000), null);

    assert.equal(shouldArmPlay({ ...playing, audioUrl: other }), true);
    assert.equal(
      shouldArmPlay({ ...playing, force: true }),
      true
    );
  });

  it('does not arm a resume of the loaded paused song, and still arms a replay after it ended', () => {
    const url = 'https://cdn.example/song.mp3';
    const paused = {
      songId: 'song-1',
      audioUrl: url,
      isPlaying: false,
      currentSongId: 'song-1',
      currentAudioUrl: url,
    };
    assert.equal(shouldArmPlay(paused), false);
    const counter = createAudiblePlayCounter();
    if (shouldArmPlay(paused)) counter.arm(paused.songId, paused.audioUrl);
    assert.equal(counter.playing(url, 3_000), null);

    assert.equal(shouldArmPlay({ ...paused, force: true }), true);
    counter.arm(paused.songId, paused.audioUrl, true);
    assert.deepEqual(counter.playing(url, 4_000), { songId: 'song-1', audioUrl: url });
  });

  it('does not restart the version chip that is already playing', () => {
    const url = 'https://cdn.example/version-a.mp3';
    const current = {
      isPlaying: true,
      currentSongId: 'song-1',
      currentAudioUrl: url,
      songId: 'song-1',
      audioUrl: url,
    };
    assert.equal(shouldStartVersion(current), false);
    assert.equal(shouldStartVersion({ ...current, isPlaying: false }), true);
    assert.equal(shouldStartVersion({ ...current, audioUrl: 'https://cdn.example/version-b.mp3' }), true);
  });
});

describe('play count mark', () => {
  it('renders the triangle and short number, and hides zero', () => {
    const shown = renderToStaticMarkup(createElement(PlayCount, { count: 1200 }));
    assert.match(shown, /class="sr-only"/);
    assert.match(shown, /sr-only">1,200 plays</);
    assert.match(shown, /aria-hidden="true"/);
    assert.match(shown, /1\.2K/);
    assert.equal(shown.includes('aria-label'), false);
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
    assert.match(html, /sr-only">1,200 plays</);
    assert.match(html, /play-count-sentence/);
    assert.match(html, /aria-hidden="true"/);
    const one = renderToStaticMarkup(createElement(PlayCount, { count: 1, variant: 'sentence' }));
    assert.match(one, /sr-only">1 play</);
    assert.match(one, /aria-hidden="true">/);
    assert.match(one, />1 play</);
    assert.equal(one.includes('1 plays'), false);
    assert.equal(one.includes('aria-label'), false);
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
    assert.equal(css.includes('song-listing-count'), false);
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
    assert.match(provider, /onAudioPlaying/);
    assert.match(provider, /playCounter\.current\.playing\(/);
    const arms = provider.match(/armPlay\(/g) || [];
    assert.equal(arms.length >= 3, true);
    assert.match(provider, /playCounter\.current\.fail\(/);
    assert.match(provider, /playCounter\.current\.block\(/);
    const listen = readFileSync('components/player/ListenPlayer.tsx', 'utf8');
    const studio = readFileSync('components/songs/SpotifyPlayer.tsx', 'utf8');
    assert.match(listen, /addEventListener\('playing'/);
    assert.match(studio, /addEventListener\('playing'/);
    assert.match(listen, /onAutoplayBlocked/);
    assert.match(studio, /onAutoplayBlocked/);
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
    assert.match(html, /sr-only">1,200 plays</);
    assert.equal(html.includes('aria-label="1,200 plays"'), false);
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

function listingSong(playCount: number) {
  return {
    id: 'song-1',
    ownerId: 'owner',
    artistId: 'artist-1',
    artistVersionId: 'ver',
    title: 'Night Bus',
    isPublic: true,
    createdAt: { toMillis: () => 0 },
    updatedAt: { toMillis: () => 0 },
    deletedAt: null,
    currentVersionId: 'ver',
    parentSongId: null,
    collaborationType: null,
    albumCoverPath: null,
    albumCoverThumbnail: null,
    coverPosterUrl: null,
    coverVideoUrl: null,
    coverMotionStatus: null,
    playCount,
  };
}

function renderCard(element: ReturnType<typeof createElement>): string {
  return renderToStaticMarkup(createElement(SongPlayerStaticProvider, null, element));
}

describe('song card play counts', () => {
  const longName = 'Kettle and the Very Long Orchestra Name';

  it('shows the count beside the artist name on Discover', () => {
    const html = renderCard(
      createElement(DiscoverSongCard, {
        song: listingSong(1200) as never,
        artistName: longName,
      })
    );
    assert.match(html, /min-w-0 shrink truncate/);
    assert.match(html, new RegExp(longName));
    assert.match(html, /play-count-sep/);
    assert.match(html, /1\.2K/);
  });

  it('shows the Discover count with no separator when the artist name is missing', () => {
    const html = renderCard(
      createElement(DiscoverSongCard, {
        song: listingSong(842) as never,
      })
    );
    assert.match(html, /842/);
    assert.match(html, /sr-only">842 plays</);
    assert.equal(html.includes('play-count-sep'), false);
  });

  it('shows the count beside the artist name on a song card', () => {
    const html = renderCard(
      createElement(SongCard, {
        song: listingSong(1200) as never,
        artistName: longName,
      })
    );
    assert.match(html, /min-w-0 shrink truncate/);
    assert.match(html, new RegExp(longName));
    assert.match(html, /play-count-sep/);
    assert.match(html, /1\.2K/);
  });

  it('shows the song card count with no separator when the artist name is missing', () => {
    const html = renderCard(
      createElement(SongCard, {
        song: listingSong(842) as never,
      })
    );
    assert.match(html, /842/);
    assert.match(html, /sr-only">842 plays</);
    assert.equal(html.includes('play-count-sep'), false);
    assert.equal(html.includes('·'), false);
  });
});

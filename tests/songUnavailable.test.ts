import './render-setup';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { SongUnavailable } from '../components/songs/SongUnavailable';
import { metadataFromShareFacts } from '../lib/songs/shareCard';
import {
  SONG_UNAVAILABLE,
  SONG_UNAVAILABLE_YET,
  fanSongPageKind,
  songUnavailableCopy,
} from '../lib/songs/unavailable';

const SECRET = 'Midnight Demo Title';

const NOW = 1_700_000_000_000;
const MINUTE = 60 * 1000;

describe('song unavailable copy', () => {
  const making = { audioReady: false as const, deletedAt: null, generationStatus: null };

  it('says yet only while a song is still being made and younger than 60 minutes', () => {
    assert.equal(
      songUnavailableCopy({ ...making, createdAt: NOW - 59 * MINUTE }, NOW),
      SONG_UNAVAILABLE_YET
    );
    assert.equal(
      songUnavailableCopy({ ...making, createdAt: NOW - 61 * MINUTE }, NOW),
      SONG_UNAVAILABLE
    );
    assert.equal(
      songUnavailableCopy({ ...making, createdAt: NOW + 5 * MINUTE }, NOW),
      SONG_UNAVAILABLE
    );
    assert.equal(songUnavailableCopy({ ...making }, NOW), SONG_UNAVAILABLE);
    assert.equal(
      songUnavailableCopy(
        { ...making, generationStatus: 'failed', createdAt: NOW - 59 * MINUTE },
        NOW
      ),
      SONG_UNAVAILABLE
    );
    assert.equal(
      songUnavailableCopy({ ...making, deletedAt: 1, createdAt: NOW - 59 * MINUTE }, NOW),
      SONG_UNAVAILABLE
    );
    assert.equal(songUnavailableCopy(null, NOW), SONG_UNAVAILABLE);
    const young = NOW - 10 * MINUTE;
    assert.equal(
      songUnavailableCopy(
        { audioReady: undefined, deletedAt: null, generationStatus: 'pending', createdAt: { seconds: Math.floor(young / 1000), nanoseconds: 0 } },
        NOW,
        []
      ),
      SONG_UNAVAILABLE_YET
    );
    assert.equal(
      songUnavailableCopy(
        { audioReady: undefined, deletedAt: null, generationStatus: null, createdAt: { _seconds: Math.floor(young / 1000), _nanoseconds: 0 } },
        NOW,
        [{ audioURL: null }]
      ),
      SONG_UNAVAILABLE_YET
    );
    assert.equal(
      songUnavailableCopy(
        { audioReady: undefined, deletedAt: null, generationStatus: 'completed', createdAt: young },
        NOW,
        []
      ),
      SONG_UNAVAILABLE
    );
    assert.equal(SONG_UNAVAILABLE_YET, "This song isn't available yet.");
    assert.equal(SONG_UNAVAILABLE, "This song isn't available.");
  });
});

describe('song unavailable page', () => {
  it('renders the Ice Go to Home button and no song title, lyrics, or audio', () => {
    const html = renderToStaticMarkup(
      createElement(SongUnavailable, { message: SONG_UNAVAILABLE_YET })
    );
    assert.match(html, /This song isn&#x27;t available yet\./);
    assert.match(html, /href="\/"/);
    assert.match(html, />Go to Home</);
    assert.match(html, /listen-btn-primary/);
    assert.equal(html.includes(SECRET), false);
    assert.equal(html.includes('lyrics'), false);
    assert.equal(html.includes('audio'), false);

    const plain = renderToStaticMarkup(createElement(SongUnavailable, { message: SONG_UNAVAILABLE }));
    assert.match(plain, /This song isn&#x27;t available\./);
    assert.equal(plain.includes('yet'), false);

    const css = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8');
    assert.match(css, /\.listen-btn-primary[\s\S]*?background:\s*var\(--accent-cta\)/);
    assert.match(css, /border-radius:\s*var\(--radius,\s*12px\)/);
    assert.match(css, /--radius:\s*12px/);
    assert.match(css, /--accent-cta:\s*var\(--accent\)/);
  });

  it('noindexes the state without the song title, and 404s only a missing song', () => {
    const pending = metadataFromShareFacts({
      gate: 'unavailable',
      message: SONG_UNAVAILABLE_YET,
    });
    assert.equal(pending.notFound, false);
    if (!pending.notFound) {
      const meta = JSON.stringify(pending.metadata);
      assert.equal(meta.includes(SECRET), false);
      assert.match(meta, /isn't available yet/);
      const robots = pending.metadata.robots as { index?: boolean; follow?: boolean };
      assert.equal(robots.index, false);
      assert.equal(robots.follow, false);
      assert.equal(JSON.stringify(pending.metadata.openGraph).includes(SECRET), false);
    }
    assert.equal(metadataFromShareFacts({ gate: 'not-found' }).notFound, true);

    const pendingSong = {
      id: 'pending',
      ownerId: 'alice',
      isPublic: true,
      deletedAt: null,
      audioReady: false,
      title: SECRET,
      createdAt: NOW - 59 * MINUTE,
    };
    const failedSong = { ...pendingSong, id: 'failed', generationStatus: 'failed' as const };
    assert.equal(fanSongPageKind(null, null, []), 'missing');
    assert.equal(fanSongPageKind(pendingSong, null, []), 'unavailable');
    assert.equal(songUnavailableCopy(pendingSong, NOW), SONG_UNAVAILABLE_YET);
    assert.equal(fanSongPageKind(failedSong, null, []), 'unavailable');
    assert.equal(songUnavailableCopy(failedSong, NOW), SONG_UNAVAILABLE);
    assert.equal(fanSongPageKind(pendingSong, 'alice', []), 'play');
    const shown = renderToStaticMarkup(
      createElement(SongUnavailable, { message: songUnavailableCopy(pendingSong, NOW) })
    );
    assert.match(shown, /<h1 class="listen-h1 song-unavailable-title[^"]*"[^>]*>[^<]*available yet/);
    assert.equal(shown.includes(SECRET), false);
  });

  it('sizes only the unavailable heading at 28px, then 32px from 768px', () => {
    const html = renderToStaticMarkup(createElement(SongUnavailable, { message: SONG_UNAVAILABLE }));
    assert.match(html, /<h1 class="listen-h1 song-unavailable-title/);
    const css = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8');
    assert.match(
      css,
      /html\.listen \.listen-h1\.song-unavailable-title \{\s*font-size:\s*28px;/
    );
    assert.match(
      css,
      /@media \(min-width: 768px\) \{\s*html\.listen \.listen-h1\.song-unavailable-title \{\s*font-size:\s*32px;/
    );
    assert.match(css, /html\.listen \.listen-h1 \{\s*font-family:[\s\S]*?font-size:\s*40px;/);
    assert.match(
      css,
      /@media \(min-width: 768px\) \{\s*html\.listen main h1,\s*html\.listen \.listen-h1 \{\s*font-size:\s*48px;/
    );
  });
});

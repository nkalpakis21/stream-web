import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

describe('song progress scrubbing', () => {
  it('puts a drag scrubber on the song page cover', () => {
    const stage = readFileSync('components/songs/SongStage.tsx', 'utf8');
    const scrubber = readFileSync('components/songs/SongStageScrubber.tsx', 'utf8');
    assert.match(stage, /<SongStageScrubber/);
    assert.match(scrubber, /onPointerDown/);
    assert.match(scrubber, /onPointerMove/);
    assert.match(scrubber, /lyrics-seek/);
    assert.match(scrubber, /aria-label="Song progress"/);
  });

  it('keeps drag scrubbing on the listen player and adds it to the studio player', () => {
    const listen = readFileSync('components/player/ListenPlayer.tsx', 'utf8');
    const studio = readFileSync('components/songs/SpotifyPlayer.tsx', 'utf8');
    const css = readFileSync('components/player/listen-player.css', 'utf8');
    assert.match(listen, /onPointerDown=\{onScrubPointerDown\}/);
    assert.match(listen, /listen-player-edge/);
    assert.match(listen, /listen-player-scrub/);
    assert.match(studio, /onPointerMove/);
    assert.match(studio, /setPointerCapture/);
    assert.match(studio, /scrubbing\.current/);
    assert.match(css, /\.listen-player-edge \{[\s\S]*height: 44px/);
  });
});

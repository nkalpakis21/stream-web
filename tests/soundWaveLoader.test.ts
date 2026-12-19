import './render-setup';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { SoundWaveLoader } from '../components/ui/SoundWaveLoader';

describe('sound wave loader', () => {
  it('renders four bars and stays still when motion is reduced', () => {
    const html = renderToStaticMarkup(createElement(SoundWaveLoader, { size: 'sm' }));
    assert.equal((html.match(/<span/g) || []).length, 5);
    assert.match(html, /sound-wave-sm/);
    const css = readFileSync('components/ui/sound-wave-loader.css', 'utf8');
    assert.match(css, /@keyframes sound-wave-pulse/);
    assert.match(css, /prefers-reduced-motion: reduce/);
    assert.match(css, /animation: none/);
  });

  it('drops the fake song job progress bar', () => {
    const bar = readFileSync('components/songs/SongJobBar.tsx', 'utf8');
    assert.match(bar, /SoundWaveLoader/);
    assert.equal(bar.includes('song-job-bar-fill'), false);
    const css = readFileSync('app/globals.css', 'utf8');
    assert.equal(css.includes('song-job-bar-fill'), false);
  });
});

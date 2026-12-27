import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import {
  classifySwipe,
  continueDrag,
  pinchTransform,
  touchAngle,
  touchDistance,
} from '../lib/stories/gestures';

describe('story gesture math', () => {
  it('continues a drag from the current text position', () => {
    assert.deepEqual(continueDrag({ x: 40, y: 80 }, 12, -6), { x: 52, y: 74 });
    const next = continueDrag({ x: 0.4, y: 0.5 }, 40, -20, { width: 400, height: 800 });
    assert.equal(next.x, 0.5);
    assert.equal(next.y, 0.475);
  });

  it('pinches from the current scale and rotation using distance and angle', () => {
    const start = { scale: 1.2, rotation: 10 };
    const pinched = pinchTransform(start, 100, 0, 150, 30);
    assert.equal(Math.round(pinched.scale * 1000) / 1000, 1.8);
    assert.equal(pinched.rotation, 40);
    assert.equal(touchDistance({ x: 0, y: 0 }, { x: 3, y: 4 }), 5);
    assert.equal(Math.round(touchAngle({ x: 0, y: 0 }, { x: 0, y: 10 })), 90);
  });

  it('separates taps from swipe-down close and sideways artist changes', () => {
    assert.equal(classifySwipe(4, 3), 'tap');
    assert.equal(classifySwipe(8, 80), 'close');
    assert.equal(classifySwipe(-90, 10), 'next-artist');
    assert.equal(classifySwipe(90, 10), 'prev-artist');
  });
});

describe('story event emission', () => {
  it('sends story_viewed from the web viewer and keeps the other story events on the server', () => {
    const viewer = readFileSync('components/stories/StoryViewer.tsx', 'utf8');
    const server = readFileSync('lib/server/stories.ts', 'utf8');
    const route = readFileSync('app/api/stories/route.ts', 'utf8');
    assert.match(viewer, /reportStoryViewed/);
    assert.match(readFileSync('lib/analytics/reportFunnel.ts', 'utf8'), /story_viewed/);
    assert.match(server, /story_posted/);
    assert.match(server, /story_deleted/);
    assert.match(server, /story_reported/);
    assert.match(server, /story_post_failed/);
    assert.match(route, /recordStoryPostFailed/);
  });
});

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import {
  classifySwipe,
  continueDrag,
  createPinchTracker,
  pinchPointerDown,
  pinchPointerMove,
  pinchPointerUp,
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

  it('tracks a pinch when the second finger lands off the text', () => {
    const tracker = createPinchTracker();
    const layer = { scale: 1, rotation: 0 };
    pinchPointerDown(tracker, 1, { x: 100, y: 100 }, layer);
    pinchPointerDown(tracker, 2, { x: 200, y: 100 }, layer);
    const next = pinchPointerMove(tracker, 2, { x: 200, y: 200 });
    assert.ok(next);
    assert.equal(Math.round((next?.scale ?? 0) * 1000) / 1000, 1.414);
    assert.equal(Math.round(next?.rotation ?? 0), 45);
    pinchPointerUp(tracker, 2);
    assert.equal(pinchPointerMove(tracker, 1, { x: 110, y: 100 }), null);
  });

  it('keeps pinch tracking on the editor frame and the resize handle at every width', () => {
    const editor = readFileSync('components/stories/StoryEditor.tsx', 'utf8');
    const css = readFileSync('components/stories/stories.css', 'utf8');
    assert.match(editor, /className="st-frame"[\s\S]*onPointerDown=\{onFramePointerDown\}/);
    assert.match(editor, /createPinchTracker/);
    assert.match(css, /\.st-frame \{[\s\S]*touch-action: none/);
    assert.equal(css.includes('.st-handle { display: none; }'), false);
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

describe('story editor and owner viewer', () => {
  it('grows the text field, ends typing on an outside tap, and has no Done button', () => {
    const editor = readFileSync('components/stories/StoryEditor.tsx', 'utf8');
    const css = readFileSync('components/stories/stories.css', 'utf8');
    assert.equal(editor.includes('STORY_DONE'), false);
    assert.equal(editor.includes('placeholder='), false);
    assert.match(editor, /className="st-type"/);
    assert.match(editor, /if \(typingRef\.current\) \{\s*finishType\(\);/);
    assert.match(editor, /if \(!gestureMoved\.current\) startType\(\);/);
    assert.match(css, /\.st-type \{[\s\S]*display: inline-grid/);
    assert.match(css, /\.st-type::after/);
    assert.match(css, /min-width: 16px/);
    assert.match(editor, /visualViewport/);
    assert.match(editor, /typeTop \?\? placed\.y \* 100/);
  });

  it('opens Your story in the viewer and puts owner delete on a menu bar', () => {
    const home = readFileSync('components/stories/StoriesHome.tsx', 'utf8');
    const viewer = readFileSync('components/stories/StoryViewer.tsx', 'utf8');
    assert.match(home, /if \(own && own\.kind === 'own' && own\.artists\.length > 0\) setViewer\('own'\)/);
    assert.match(viewer, /className="st-ownerbar"/);
    assert.match(viewer, /own && !menu/);
    assert.match(viewer, /photo\.ownerId === viewerId/);
    assert.match(viewer, /STORY_DELETE_TITLE/);
    assert.match(viewer, /paused \|\| menu/);
    assert.equal(viewer.includes("menu === 'menu' && own"), false);
  });

  it('fills the active bar with a linear transform animation and resumes from the current progress', () => {
    const viewer = readFileSync('components/stories/StoryViewer.tsx', 'utf8');
    const css = readFileSync('components/stories/stories.css', 'utf8');
    assert.equal(viewer.includes('setInterval'), false);
    assert.equal(viewer.includes('progress * 100'), false);
    assert.match(viewer, /fillFromRef/);
    assert.match(viewer, /animationPlayState: paused \|\| menu \? 'paused' : 'running'/);
    assert.match(viewer, /captureFill/);
    assert.match(css, /transform-origin: left center/);
    assert.match(css, /@keyframes st-story-fill/);
    assert.match(css, /animation-timing-function: linear/);
    assert.match(css, /\.st-bar \{[\s\S]*height: 3px/);
    assert.match(css, /\.st-bar \{[\s\S]*border-radius: 9999px/);
    assert.match(css, /\.st-bar \{[\s\S]*overflow: hidden/);
    const fillRule = css.match(/\.st-bar > i \{[^}]*\}/)?.[0] ?? '';
    assert.equal(fillRule.includes('border-radius'), false);
  });

  it('tints the lyrics card on the mobile breakpoint and keeps desktop on the current surface', () => {
    const css = readFileSync('app/globals.css', 'utf8');
    const section = readFileSync('components/lyrics/LyricsSection.tsx', 'utf8');
    assert.match(section, /lyrics-card-title/);
    assert.match(css, /\.lyrics-card-title \{[\s\S]*font-size: 16px/);
    assert.match(css, /html\.listen \.lyrics-listen \{[\s\S]*font-size: 23px/);
    assert.match(css, /html\.listen \.lyrics-listen \{[\s\S]*font-weight: 700/);
    assert.match(css, /\.lyrics-card \{[\s\S]*background: var\(--surface, #14141C\)/);
    assert.match(css, /@media \(max-width: 1023px\) \{\s*\.lyrics-card \{\s*background: rgba\(109, 92, 255, 0\.16\)/);
  });

  it('keeps the more and close buttons together on the right', () => {
    const viewer = readFileSync('components/stories/StoryViewer.tsx', 'utf8');
    const css = readFileSync('components/stories/stories.css', 'utf8');
    assert.match(viewer, /className="st-vactions"/);
    assert.match(css, /\.st-vactions \{[\s\S]*margin-left: auto/);
    assert.match(css, /\.st-vactions \{[\s\S]*gap: 10px/);
    assert.match(css, /\.st-iconbtn \{[\s\S]*width: 44px/);
  });
});

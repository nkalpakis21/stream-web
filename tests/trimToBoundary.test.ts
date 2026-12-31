import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { trimToBoundary } from '../lib/create/trimToBoundary';

describe('trimToBoundary', () => {
  it('keeps text that already fits', () => {
    assert.equal(trimToBoundary('warm alto. pop', 1000), 'warm alto. pop');
  });

  it('cuts at the last sentence end within max', () => {
    const text = 'Warm alto vocal. Bright chorus hook. Extra words that overflow the cap';
    const trimmed = trimToBoundary(text, 40);
    assert.equal(trimmed, 'Warm alto vocal. Bright chorus hook');
    assert.ok(trimmed.length <= 40);
  });

  it('cuts at the last word boundary when no sentence fits', () => {
    const text = 'warm alto vocal with a bright chorus hook';
    const trimmed = trimToBoundary(text, 22);
    assert.equal(trimmed, 'warm alto vocal with a');
    assert.ok(trimmed.length <= 22);
  });

  it('hard-cuts when there is no space', () => {
    const text = 'abcdefghijklmnopqrstuvwxyz';
    const trimmed = trimToBoundary(text, 10);
    assert.equal(trimmed, 'abcdefghij');
    assert.ok(trimmed.length <= 10);
  });

  it('never exceeds max', () => {
    const samples = [
      'short',
      'One sentence. Another sentence that keeps going past the limit.',
      'word '.repeat(80),
      'x'.repeat(120),
    ];
    for (const sample of samples) {
      assert.ok(trimToBoundary(sample, 25).length <= 25);
    }
  });
});

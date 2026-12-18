import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isOptimizableCoverUrl } from '../lib/covers/optimizableImage';

describe('home cover optimizer hosts', () => {
  it('allows Firebase Storage and the other production cover hosts', () => {
    assert.equal(
      isOptimizableCoverUrl(
        'https://firebasestorage.googleapis.com/v0/b/app/o/songs%2Fposter.jpg?alt=media&token=t'
      ),
      true
    );
    assert.equal(isOptimizableCoverUrl('https://v3.fal.media/files/poster.jpg'), true);
    assert.equal(isOptimizableCoverUrl('https://lh3.googleusercontent.com/a/face'), true);
    assert.equal(isOptimizableCoverUrl('https://unknown.example/poster.jpg'), false);
    assert.equal(isOptimizableCoverUrl('not a url'), false);
  });
});

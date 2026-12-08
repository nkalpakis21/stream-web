import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isHiddenComment } from '../lib/comments/visibility';
import { blockTimeoutFrames } from '../lib/safety/blockList';
import { BlockWriteTimeoutError, rejectOnTimeout } from '../lib/safety/timeout';

describe('block write timeout', () => {
  it('resolves when the write finishes before the deadline', async () => {
    const value = await rejectOnTimeout(Promise.resolve('saved'), 50);
    assert.equal(value, 'saved');
  });

  it('rejects at the deadline and still resolves once the write finishes', async () => {
    let finish: (value: string) => void = () => undefined;
    const work = new Promise<string>(resolve => {
      finish = resolve;
    });
    const error = await rejectOnTimeout(work, 20).then(
      () => null,
      (caught: unknown) => caught
    );
    assert.ok(error instanceof BlockWriteTimeoutError);
    let late = 'pending';
    const settled = error.late.then(() => {
      late = 'success';
    });
    assert.equal(late, 'pending');
    finish('saved');
    await settled;
    assert.equal(late, 'success');
  });

  it('keeps the author hidden through a late success and removes them only if the write fails', () => {
    const comment = { id: 'c-ben', authorId: 'ben', deleted: false };
    const resolved = blockTimeoutFrames(['ada'], 'ben', 'resolved');
    assert.equal(resolved.length, 3);
    for (const frame of resolved) {
      assert.equal(isHiddenComment(comment, new Set(frame), new Set()), true);
    }
    const rejected = blockTimeoutFrames(['ada'], 'ben', 'rejected');
    assert.equal(isHiddenComment(comment, new Set(rejected[0]), new Set()), true);
    assert.equal(isHiddenComment(comment, new Set(rejected[1]), new Set()), true);
    assert.equal(isHiddenComment(comment, new Set(rejected[2]), new Set()), false);
    assert.deepEqual(rejected[2], ['ada']);
  });

  it('keeps a real write failure instead of calling it a timeout', async () => {
    await assert.rejects(
      rejectOnTimeout(Promise.reject(new Error('rules')), 50),
      (error: unknown) => error instanceof Error && error.message === 'rules'
    );
  });
});

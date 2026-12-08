import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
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

  it('keeps a real write failure instead of calling it a timeout', async () => {
    await assert.rejects(
      rejectOnTimeout(Promise.reject(new Error('rules')), 50),
      (error: unknown) => error instanceof Error && error.message === 'rules'
    );
  });
});

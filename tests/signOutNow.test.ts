import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { signOutNow } from '../lib/auth/signOutNow';

describe('web sign-out', () => {
  it('does not wait for a hanging viewer-cookie DELETE', async () => {
    let releaseDelete: () => void = () => undefined;
    let deleteStarted = false;
    let deleteFinished = false;
    const hanging = new Promise<void>(resolve => {
      releaseDelete = () => {
        deleteFinished = true;
        resolve();
      };
    });
    let signedOutAt = 0;
    const started = Date.now();
    await signOutNow({
      clearHint: () => undefined,
      deleteCookie: () => {
        deleteStarted = true;
        return hanging;
      },
      signOut: async () => {
        signedOutAt = Date.now();
      },
    });
    assert.equal(deleteStarted, true);
    assert.equal(deleteFinished, false);
    assert.ok(signedOutAt - started < 200);

    const source = readFileSync(
      new URL('../components/providers/AuthProvider.tsx', import.meta.url),
      'utf8'
    );
    const body = source.slice(source.indexOf('const handleSignOut'), source.indexOf('return ('));
    assert.match(body, /signOutNow\(/);
    assert.doesNotMatch(body, /await publishViewerCookie/);

    releaseDelete();
    await hanging;
    assert.equal(deleteFinished, true);
  });

  it('still signs out when the viewer-cookie DELETE fails', async () => {
    let signedOut = false;
    await signOutNow({
      clearHint: () => undefined,
      deleteCookie: async () => {
        throw new Error('network');
      },
      signOut: async () => {
        signedOut = true;
      },
    });
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.equal(signedOut, true);
  });
});

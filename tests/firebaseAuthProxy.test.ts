import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const require = createRequire(import.meta.url);

describe('Firebase auth domain proxy', () => {
  it('rewrites the sign-in helper to firebaseapp.com and keeps the current auth domain default', async () => {
    const config = require('../next.config.js') as {
      trailingSlash?: boolean;
      rewrites: () => Promise<Array<{ source: string; destination: string }>>;
      redirects: () => Promise<Array<{ source: string }>>;
    };
    const rewrites = await config.rewrites();
    assert.deepEqual(rewrites, [
      {
        source: '/__/auth/:path*',
        destination: 'https://stream-prod-864df.firebaseapp.com/__/auth/:path*',
      },
      {
        source: '/__/firebase/:path*',
        destination: 'https://stream-prod-864df.firebaseapp.com/__/firebase/:path*',
      },
    ]);
    assert.equal(config.trailingSlash, undefined);
    const redirects = await config.redirects();
    assert.equal(
      redirects.some((rule) => rule.source.includes('__/')),
      false
    );

    const firebase = readFileSync('lib/firebase/config.ts', 'utf8');
    assert.match(
      firebase,
      /authDomain: process\.env\.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN \|\| 'stream-prod-864df\.firebaseapp\.com'/
    );
    const auth = readFileSync('components/providers/AuthProvider.tsx', 'utf8');
    assert.match(auth, /signInWithPopup/);
    assert.doesNotMatch(auth, /signInWithRedirect/);
  });
});

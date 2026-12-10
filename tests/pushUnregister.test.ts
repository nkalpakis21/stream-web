import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { NextRequest } from 'next/server';
import { setAdminDbForTests } from '../lib/firebase/admin';
import { COLLECTIONS } from '../lib/firebase/collections';
import { pushTokenDocId } from '../lib/server/expoPush';
import { POST, setPushUnregisterForTests } from '../lib/server/pushUnregister';

const TOKEN = 'ExponentPushToken[abc12345]';

type DocData = Record<string, unknown>;

function createMemoryAdminDb() {
  const docs = new Map<string, DocData>();

  function at(path: string) {
    return {
      collection(name: string) {
        return collection(`${path}/${name}`);
      },
      async set(data: DocData) {
        docs.set(path, { ...data });
      },
      async delete() {
        docs.delete(path);
      },
    };
  }

  function collection(path: string) {
    return {
      doc(id: string) {
        return at(`${path}/${id}`);
      },
    };
  }

  return {
    db: {
      collection(name: string) {
        return collection(name);
      },
    },
    has(path: string) {
      return docs.has(path);
    },
  };
}

function tokenPath(uid: string, token: string): string {
  return `${COLLECTIONS.users}/${uid}/pushTokens/${pushTokenDocId(token)}`;
}

function post(body: unknown, authorization?: string): NextRequest {
  const headers = new Headers();
  if (authorization) headers.set('authorization', authorization);
  return new NextRequest('https://streamstar.xyz/api/push/unregister', {
    method: 'POST',
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

afterEach(() => {
  setPushUnregisterForTests(null);
  setAdminDbForTests(null);
});

describe('POST /api/push/unregister', () => {
  it('rejects a missing bearer token and a missing body token', async () => {
    setPushUnregisterForTests({
      verifyToken: async () => {
        throw new Error('invalid');
      },
    });

    const missingAuth = await POST(post({ token: TOKEN }));
    assert.equal(missingAuth.status, 401);

    const invalid = await POST(post({ token: TOKEN }, 'Bearer nope'));
    assert.equal(invalid.status, 401);

    setPushUnregisterForTests({
      verifyToken: async () => ({ uid: 'alice' }),
    });

    const noBody = await POST(post(undefined, 'Bearer token'));
    assert.equal(noBody.status, 400);

    const empty = await POST(post({ token: '' }, 'Bearer token'));
    assert.equal(empty.status, 400);

    const blank = await POST(post({ token: '   ' }, 'Bearer token'));
    assert.equal(blank.status, 400);
  });

  it('deletes only the caller token and stays 204 when it is already gone', async () => {
    const memory = createMemoryAdminDb();
    setAdminDbForTests(memory.db);
    setPushUnregisterForTests({
      verifyToken: async () => ({ uid: 'alice' }),
    });

    const id = pushTokenDocId(TOKEN);
    const alicePath = tokenPath('alice', TOKEN);
    const bobPath = tokenPath('bob', TOKEN);
    await memory.db.collection(COLLECTIONS.users).doc('alice').collection('pushTokens').doc(id).set({
      token: TOKEN,
      platform: 'ios',
    });
    await memory.db.collection(COLLECTIONS.users).doc('bob').collection('pushTokens').doc(id).set({
      token: TOKEN,
      platform: 'ios',
    });

    const deleted = await POST(post({ token: TOKEN }, 'Bearer token'));
    assert.equal(deleted.status, 204);
    assert.equal(memory.has(alicePath), false);
    assert.equal(memory.has(bobPath), true);

    const again = await POST(post({ token: TOKEN, uid: 'bob' } as { token: string }, 'Bearer token'));
    assert.equal(again.status, 400);
    assert.equal(memory.has(bobPath), true);

    const gone = await POST(post({ token: TOKEN }, 'Bearer token'));
    assert.equal(gone.status, 204);
    assert.equal(memory.has(alicePath), false);
    assert.equal(memory.has(bobPath), true);
  });
});

/**
 * Firestore rules tests. Run with the emulator:
 *   pnpm test:rules
 *
 * Each case is an inventoried client-SDK operation (allowed for the right
 * principal) or an abuse case (denied).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';

const hostPort = (process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080').split(':');

const testEnv = await initializeTestEnvironment({
  projectId: 'demo-stream-rules',
  firestore: {
    rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8'),
    host: hostPort[0],
    port: Number(hostPort[1]),
  },
});

test.after(async () => {
  await testEnv.cleanup();
});

test.beforeEach(async () => {
  await testEnv.clearFirestore();
});

const now = new Date('2026-01-15T00:00:00.000Z');

function dbFor(uid) {
  return uid
    ? testEnv.authenticatedContext(uid).firestore()
    : testEnv.unauthenticatedContext().firestore();
}

async function seed(writer) {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await writer(context.firestore());
  });
}

function artistData(overrides = {}) {
  return {
    id: 'artist1',
    ownerId: 'alice',
    name: 'Nova',
    nameLowercase: 'nova',
    avatarURL: null,
    styleDNA: { genres: ['pop'], moods: ['bright'], tempoRange: { min: 90, max: 120 }, influences: [] },
    lore: 'A public artist',
    vocalIdentity: null,
    isPublic: true,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    currentVersionId: 'av1',
    pumpFun: {
      mint: null,
      url: null,
      symbol: null,
      launchedAt: null,
      creatorWallet: null,
    },
    x: {
      status: 'disconnected',
      username: null,
      userId: null,
      connectedAt: null,
      pausedAt: null,
      lastError: null,
      lastErrorAt: null,
      profileSyncedAt: null,
      recentPostTexts: [],
      posts: [],
    },
    ...overrides,
  };
}

function songData(overrides = {}) {
  return {
    id: 'song1',
    ownerId: 'alice',
    artistId: 'artist1',
    artistVersionId: 'av1',
    title: 'First Light',
    isPublic: true,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    currentVersionId: 'ver1',
    parentSongId: null,
    collaborationType: null,
    albumCoverPath: null,
    albumCoverThumbnail: null,
    coverPosterUrl: null,
    coverVideoUrl: null,
    coverMotionStatus: null,
    coverMotionError: null,
    coverUpdatedAt: null,
    coverProvider: null,
    playCount: 0,
    ...overrides,
  };
}

function versionData(overrides = {}) {
  return {
    id: 'ver1',
    songId: 'song1',
    versionNumber: 1,
    title: 'First Light',
    createdBy: 'alice',
    createdAt: now,
    parentVersionId: null,
    audioURL: null,
    providerOutputId: null,
    isPrimary: true,
    ...overrides,
  };
}

async function seedCatalog() {
  await seed(async (db) => {
    await setDoc(doc(db, 'artists/artist1'), artistData());
    await setDoc(doc(db, 'artistVersions/av1'), {
      id: 'av1',
      artistId: 'artist1',
      versionNumber: 1,
      name: 'Nova',
      avatarURL: null,
      styleDNA: { genres: ['pop'], moods: ['bright'], tempoRange: { min: 90, max: 120 }, influences: [] },
      lore: 'A public artist',
      vocalIdentity: null,
      createdBy: 'alice',
      createdAt: now,
      parentVersionId: null,
    });
    await setDoc(doc(db, 'artists/privateArtist'), artistData({
      id: 'privateArtist',
      name: 'Nova',
      nameLowercase: 'nova',
      isPublic: false,
    }));
    await setDoc(doc(db, 'songs/song1'), songData());
    await setDoc(doc(db, 'songs/privateSong'), songData({
      id: 'privateSong',
      isPublic: false,
      title: 'Unreleased',
    }));
    await setDoc(doc(db, 'songVersions/ver1'), versionData());
    await setDoc(doc(db, 'songVersions/privateVer'), versionData({
      id: 'privateVer',
      songId: 'privateSong',
    }));
    await setDoc(doc(db, 'generations/gen1'), {
      id: 'gen1',
      songId: 'song1',
      artistVersionId: 'av1',
      songVersionId: null,
      prompt: { structured: {}, freeText: 'a chorus' },
      parameters: {},
      provider: 'musicgpt',
      status: 'pending',
      providerTaskId: 'task-1',
      providerConversionIds: null,
      providerProcessedConversions: [],
      output: { audioURL: null, stems: null, metadata: {} },
      error: null,
      createdAt: now,
      completedAt: null,
      contentHash: null,
    });
    await setDoc(doc(db, 'users/alice'), {
      displayName: 'Alice',
      photoURL: null,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    });
    await setDoc(doc(db, 'users/alice/private/profile'), {
      email: 'alice@example.com',
      solanaWalletAddress: 'Wallet1111111111111111111111111111111111',
    });
    await setDoc(doc(db, 'playRateLimits/limit1'), { count: 1 });
    await setDoc(doc(db, 'coinMetadataUploads/alice'), { uid: 'alice' });
    await setDoc(doc(db, 'coinMetadataUploads/alice/coinUploads/upload1'), {
      expireAt: now,
    });
    await setDoc(doc(db, 'config/mobile'), {
      walletEnabled: true,
      coinsEnabled: true,
    });
    await setDoc(doc(db, 'artistXAuth/artist1'), {
      accessToken: 'secret-access',
      refreshToken: 'secret-refresh',
      ownerId: 'alice',
    });
    await setDoc(doc(db, 'xSongPosts/song1'), {
      songId: 'song1',
      status: 'posted',
    });
  });
}

test('signed-out users can read public artists and songs', async () => {
  await seedCatalog();
  const anon = dbFor(null);
  await assertSucceeds(getDoc(doc(anon, 'artists/artist1')));
  await assertSucceeds(getDoc(doc(anon, 'songs/song1')));
  await assertSucceeds(getDocs(query(collection(anon, 'artists'), where('isPublic', '==', true))));
  await assertSucceeds(getDocs(query(collection(anon, 'songs'), where('isPublic', '==', true))));
});

test('client get of a private artist is denied for signed-out and non-owner', async () => {
  await seedCatalog();
  await assertFails(getDoc(doc(dbFor(null), 'artists/privateArtist')));
  await assertFails(getDoc(doc(dbFor('bob'), 'artists/privateArtist')));
  await assertSucceeds(getDoc(doc(dbFor('alice'), 'artists/privateArtist')));
});

test('signed-out users cannot read private artists or songs', async () => {
  await seedCatalog();
  const anon = dbFor(null);
  await assertFails(getDoc(doc(anon, 'artists/privateArtist')));
  await assertFails(getDoc(doc(anon, 'songs/privateSong')));
});

test('a public song by a private artist is readable and the artist doc is not', async () => {
  await seed(async (db) => {
    await setDoc(doc(db, 'artists/privateArtist'), artistData({
      id: 'privateArtist',
      ownerId: 'alice',
      name: 'Hidden',
      nameLowercase: 'hidden',
      isPublic: false,
    }));
    await setDoc(doc(db, 'songs/publicByPrivate'), songData({
      id: 'publicByPrivate',
      artistId: 'privateArtist',
      title: 'Still Public',
      isPublic: true,
      ownerId: 'alice',
    }));
  });
  for (const uid of [null, 'bob']) {
    const client = dbFor(uid);
    const song = await assertSucceeds(getDoc(doc(client, 'songs/publicByPrivate')));
    assert.equal(song.data().title, 'Still Public');
    assert.equal(song.data().artistId, 'privateArtist');
    await assertFails(getDoc(doc(client, 'artists/privateArtist')));
    const listed = await assertSucceeds(getDocs(query(
      collection(client, 'songs'),
      where('isPublic', '==', true),
    )));
    assert.equal(listed.docs.some(snapshot => snapshot.id === 'publicByPrivate'), true);
  }
  await assertSucceeds(getDoc(doc(dbFor('alice'), 'artists/privateArtist')));
});

test('signed-in get of a missing song succeeds and signed-out get is denied', async () => {
  const alice = dbFor('alice');
  const missing = await assertSucceeds(getDoc(doc(alice, 'songs/missingSong')));
  assert.equal(missing.exists(), false);
  await assertFails(getDoc(doc(dbFor(null), 'songs/missingSong')));
});

test('private song get stays owner-only and public song get still works', async () => {
  await seedCatalog();
  await assertFails(getDoc(doc(dbFor('bob'), 'songs/privateSong')));
  await assertSucceeds(getDoc(doc(dbFor('alice'), 'songs/privateSong')));
  await assertSucceeds(getDoc(doc(dbFor(null), 'songs/song1')));
  await assertSucceeds(getDoc(doc(dbFor('bob'), 'songs/song1')));
});

test('owner can create a song after reading a missing song id in a transaction', async () => {
  await seedCatalog();
  const alice = dbFor('alice');
  const songRef = doc(alice, 'songs/c_alice_idem-key-create');
  await assertSucceeds(runTransaction(alice, async (transaction) => {
    const snap = await transaction.get(songRef);
    assert.equal(snap.exists(), false);
    transaction.set(songRef, songData({
      id: 'c_alice_idem-key-create',
      isPublic: false,
      audioReady: false,
      publicOnReady: true,
      idempotencyKey: 'idem-key-create',
      createPrompt: 'p'.repeat(1000),
      createLyrics: 'l'.repeat(5000),
      currentVersionId: 'createTxVer',
    }));
  }));
  const created = await assertSucceeds(getDoc(songRef));
  assert.equal(created.exists(), true);
  assert.equal(created.data().createPrompt.length, 1000);
  assert.equal(created.data().createLyrics.length, 5000);
});

test('owner can read and list their own private catalog', async () => {
  await seedCatalog();
  const alice = dbFor('alice');
  await assertSucceeds(getDoc(doc(alice, 'artists/privateArtist')));
  await assertSucceeds(getDoc(doc(alice, 'songs/privateSong')));
  await assertSucceeds(getDocs(query(collection(alice, 'artists'), where('ownerId', '==', 'alice'))));
  await assertSucceeds(getDocs(query(collection(alice, 'songs'), where('ownerId', '==', 'alice'))));
});

test('another user cannot list or delete someone else\'s songs', async () => {
  await seedCatalog();
  const bob = dbFor('bob');
  await assertFails(getDocs(query(collection(bob, 'songs'), where('ownerId', '==', 'alice'))));
  await assertFails(deleteDoc(doc(bob, 'songs/song1')));
  await assertFails(deleteDoc(doc(bob, 'songs/privateSong')));
  await assertFails(deleteDoc(doc(dbFor(null), 'songs/song1')));
});

test('owner can hard-delete own artist, song, and user', async () => {
  await seedCatalog();
  const alice = dbFor('alice');
  await assertSucceeds(deleteDoc(doc(alice, 'songs/song1')));
  await assertSucceeds(deleteDoc(doc(alice, 'artists/artist1')));
  await assertSucceeds(deleteDoc(doc(alice, 'users/alice')));
});

test('nobody else can delete an artist or a user', async () => {
  await seedCatalog();
  await assertFails(deleteDoc(doc(dbFor('bob'), 'artists/artist1')));
  await assertFails(deleteDoc(doc(dbFor('bob'), 'users/alice')));
  await assertFails(deleteDoc(doc(dbFor(null), 'users/alice')));
});

test('owner can create an artist, including a launched coin, and cannot seize another uid', async () => {
  const alice = dbFor('alice');
  await assertSucceeds(setDoc(doc(alice, 'artists/newArtist'), artistData({ id: 'newArtist' })));
  await assertFails(setDoc(doc(alice, 'artists/heldArtist'), artistData({
    id: 'heldArtist',
    isPublic: false,
  })));
  await assertSucceeds(setDoc(doc(alice, 'artists/voiced'), artistData({
    id: 'voiced',
    voiceSlug: 'calla',
  })));
  await assertFails(setDoc(doc(alice, 'artists/libraryVoice'), artistData({
    id: 'libraryVoice',
    voiceSlug: 'gpt-voice-1',
  })));

  await assertFails(setDoc(doc(alice, 'artists/stolen'), artistData({
    id: 'stolen',
    ownerId: 'bob',
  })));

  await assertSucceeds(setDoc(doc(alice, 'artists/coined'), artistData({
    id: 'coined',
    pumpFun: {
      mint: 'MintAddress111',
      url: 'https://pump.fun/coin',
      symbol: 'NOVA',
      launchedAt: now,
      creatorWallet: 'Wallet1111111111111111111111111111111111',
    },
  })));

  await assertFails(setDoc(doc(alice, 'artists/exempt'), artistData({
    id: 'exempt',
    mintSweepExemptAt: now,
  })));

  await assertFails(setDoc(doc(alice, 'artists/firstSeen'), artistData({
    id: 'firstSeen',
    mintFirstSeenAt: now,
  })));

  await assertFails(setDoc(doc(alice, 'artists/verified'), artistData({
    id: 'verified',
    pumpFun: {
      mint: 'MintAddress111',
      url: 'https://pump.fun/coin',
      symbol: 'NOVA',
      launchedAt: now,
      creatorWallet: 'Wallet1111111111111111111111111111111111',
      verifiedAt: now,
    },
  })));

  await assertFails(setDoc(doc(alice, 'artists/meta'), artistData({
    id: 'meta',
    coinMetadataId: 'meta-id',
    coinImagePath: 'artist-looks/alice/original.jpg',
  })));

  await assertFails(setDoc(doc(alice, 'artists/linked'), artistData({
    id: 'linked',
    x: {
      status: 'connected',
      username: 'nova',
      userId: '999',
      connectedAt: now,
      pausedAt: null,
      lastError: null,
      lastErrorAt: null,
      profileSyncedAt: null,
      recentPostTexts: [],
      posts: [],
    },
  })));
});

test('owner can update artist profile fields and cannot change ownerId, coin, or X', async () => {
  await seedCatalog();
  const alice = dbFor('alice');
  const ref = doc(alice, 'artists/artist1');
  await assertFails(updateDoc(ref, {
    name: 'Nova Two',
    nameLowercase: 'nova two',
    updatedAt: now,
  }));
  await assertSucceeds(updateDoc(ref, {
    name: 'Nova',
    nameLowercase: 'nova',
    lore: 'Updated bio',
    updatedAt: now,
  }));
  await assertFails(updateDoc(ref, { ownerId: 'bob' }));
  await assertFails(updateDoc(ref, { voiceSlug: 'harbor' }));
  await assertFails(updateDoc(ref, {
    pumpFun: {
      mint: 'MintAddress111',
      url: 'https://pump.fun/coin',
      symbol: 'NOVA',
      launchedAt: now,
      creatorWallet: 'Wallet1111111111111111111111111111111111',
    },
  }));
  await assertFails(updateDoc(ref, { 'pumpFun.verifiedAt': now }));
  await assertFails(updateDoc(ref, { mintSweepExemptAt: now }));
  await assertFails(updateDoc(ref, { mintFirstSeenAt: now }));
  await assertFails(updateDoc(ref, {
    x: {
      status: 'connected',
      username: 'nova',
      userId: '999',
      connectedAt: now,
      pausedAt: null,
      lastError: null,
      lastErrorAt: null,
      profileSyncedAt: null,
      recentPostTexts: [],
      posts: [],
    },
  }));
  await assertFails(updateDoc(doc(dbFor('bob'), 'artists/artist1'), { lore: 'hijack' }));
  await assertFails(updateDoc(ref, {
    x: {
      status: 'disconnected',
      username: null,
      userId: null,
      connectedAt: null,
      pausedAt: null,
      lastError: null,
      lastErrorAt: null,
      profileSyncedAt: null,
      recentPostTexts: [],
      posts: [],
      extra: true,
    },
  }));
  await assertFails(updateDoc(ref, { coinMetadataId: 'meta-id' }));
  await assertFails(updateDoc(ref, { coinImagePath: 'artist-looks/alice/original.jpg' }));
});

test('an artist created with x null can still be updated', async () => {
  await seed(async (db) => {
    await setDoc(doc(db, 'artists/nullX'), artistData({
      id: 'nullX',
      name: 'Null X',
      nameLowercase: 'null x',
      x: null,
    }));
  });
  await assertSucceeds(updateDoc(doc(dbFor('alice'), 'artists/nullX'), {
    lore: 'Still editable',
    updatedAt: now,
  }));
});

test('name search returns only public artists and an unbounded list is denied', async () => {
  await seedCatalog();
  const anon = dbFor(null);
  await assertFails(getDocs(query(
    collection(anon, 'artists'),
    where('nameLowercase', '==', 'nova'),
  )));
  await assertFails(getDocs(query(
    collection(anon, 'artists'),
    where('nameLowercase', '>=', 'nova'),
    where('nameLowercase', '<=', 'nova\uf8ff'),
  )));
  const found = await assertSucceeds(getDocs(query(
    collection(anon, 'artists'),
    where('isPublic', '==', true),
    where('deletedAt', '==', null),
    where('nameLowercase', '>=', 'nova'),
    where('nameLowercase', '<=', 'nova\uf8ff'),
    orderBy('nameLowercase', 'asc'),
  )));
  const ids = found.docs.map(snapshot => snapshot.id);
  assert.deepEqual(ids, ['artist1']);
  assert.equal(ids.includes('privateArtist'), false);
  await assertFails(getDocs(collection(anon, 'artists')));
  await assertFails(getDocs(query(collection(anon, 'artists'), where('deletedAt', '==', null))));
});

test('owner can create a song for their artist only, with no cover or token fields set', async () => {
  await seedCatalog();
  const alice = dbFor('alice');
  await assertSucceeds(setDoc(doc(alice, 'songs/song2'), songData({
    id: 'song2',
    title: 'Second',
    currentVersionId: 'song2ver',
  })));
  await assertFails(setDoc(doc(alice, 'songs/songTakenVersion'), songData({
    id: 'songTakenVersion',
    currentVersionId: 'ver1',
  })));
  await assertFails(setDoc(doc(alice, 'songs/songWrongArtistVersion'), songData({
    id: 'songWrongArtistVersion',
    currentVersionId: 'songWrongVer',
    artistVersionId: 'missingAv',
  })));
  await assertFails(setDoc(doc(dbFor('bob'), 'songs/song3'), songData({
    id: 'song3',
    ownerId: 'bob',
  })));
  await assertFails(setDoc(doc(alice, 'songs/song4'), songData({
    id: 'song4',
    coverPosterUrl: 'https://cdn.example/cover.jpg',
  })));
  await assertFails(setDoc(doc(alice, 'songs/song5'), songData({
    id: 'song5',
    tokenMintAddress: 'MintAddress111',
  })));
  await assertFails(setDoc(doc(alice, 'songs/songVoice'), songData({
    id: 'songVoice',
    voiceSlug: 'calla',
  })));
});

test('a client can hold a song for audio and cannot mark that song ready', async () => {
  await seedCatalog();
  const alice = dbFor('alice');
  await assertSucceeds(setDoc(doc(alice, 'songs/held'), songData({
    id: 'held',
    isPublic: false,
    audioReady: false,
    publicOnReady: true,
    idempotencyKey: 'idem-key-1',
    currentVersionId: 'heldVer',
  })));
  await assertFails(setDoc(doc(alice, 'songs/readyNow'), songData({
    id: 'readyNow',
    audioReady: true,
    currentVersionId: 'readyVer',
  })));
  await assertFails(updateDoc(doc(alice, 'songs/held'), { audioReady: true }));
  await assertFails(updateDoc(doc(alice, 'songs/held'), { publicOnReady: false }));
  await assertFails(updateDoc(doc(alice, 'songs/held'), { idempotencyKey: 'other-key-9' }));
  await assertSucceeds(setDoc(doc(alice, 'songs/heldPrompt'), songData({
    id: 'heldPrompt',
    isPublic: false,
    audioReady: false,
    createPrompt: 'a rainy chorus',
    createLyrics: 'line one',
    currentVersionId: 'heldPromptVer',
  })));
  await assertSucceeds(setDoc(doc(alice, 'songs/promptCap'), songData({
    id: 'promptCap',
    isPublic: false,
    audioReady: false,
    createPrompt: 'p'.repeat(1000),
    createLyrics: 'l'.repeat(5000),
    currentVersionId: 'promptCapVer',
  })));
  await assertFails(setDoc(doc(alice, 'songs/promptOver'), songData({
    id: 'promptOver',
    isPublic: false,
    audioReady: false,
    createPrompt: 'p'.repeat(1001),
    currentVersionId: 'promptOverVer',
  })));
  await assertFails(setDoc(doc(alice, 'songs/lyricsOver'), songData({
    id: 'lyricsOver',
    isPublic: false,
    audioReady: false,
    createPrompt: 'a rainy chorus',
    createLyrics: 'l'.repeat(5001),
    currentVersionId: 'lyricsOverVer',
  })));
  await assertFails(setDoc(doc(alice, 'songs/clientFailed'), songData({
    id: 'clientFailed',
    generationStatus: 'failed',
    currentVersionId: 'clientFailedVer',
  })));
  await assertFails(setDoc(doc(alice, 'songs/clientAttempt'), songData({
    id: 'clientAttempt',
    generationAttemptAt: now,
    currentVersionId: 'clientAttemptVer',
  })));
  await assertFails(updateDoc(doc(alice, 'songs/held'), { generationStatus: 'failed' }));
  await assertSucceeds(updateDoc(doc(alice, 'songs/held'), {
    title: 'Held renamed',
    updatedAt: now,
  }));
  await assertSucceeds(setDoc(doc(alice, 'songs/submitted'), songData({
    id: 'submitted',
    isPublic: false,
    audioReady: false,
    createSubmittedAt: now,
    currentVersionId: 'submittedVer',
  })));
  await assertFails(setDoc(doc(alice, 'songs/badStamp'), songData({
    id: 'badStamp',
    createSubmittedAt: 'yesterday',
    currentVersionId: 'badStampVer',
  })));
  await assertFails(updateDoc(doc(alice, 'songs/submitted'), {
    createSubmittedAt: new Date('2026-02-01T00:00:00.000Z'),
  }));
  await assertSucceeds(updateDoc(doc(alice, 'songs/submitted'), {
    title: 'Still held',
    updatedAt: now,
  }));
});

test('a server-marked failed shell can be retitled and the client cannot clear the flag', async () => {
  await seed(async (db) => {
    await setDoc(doc(db, 'songs/failedShell'), songData({
      id: 'failedShell',
      isPublic: false,
      audioReady: false,
      generationStatus: 'failed',
      createPrompt: 'a rainy chorus',
      currentVersionId: 'failedVer',
    }));
  });
  const alice = dbFor('alice');
  await assertSucceeds(updateDoc(doc(alice, 'songs/failedShell'), {
    title: 'Still mine',
    updatedAt: now,
  }));
  await assertFails(updateDoc(doc(alice, 'songs/failedShell'), { generationStatus: null }));
  await assertFails(updateDoc(doc(alice, 'songs/failedShell'), { createPrompt: 'rewritten' }));
  await assertFails(updateDoc(doc(alice, 'songs/failedShell'), { generationAttemptAt: now }));
});

test('clients cannot write createOptions, and a song that already has it can still be retitled', async () => {
  await seedCatalog();
  const alice = dbFor('alice');
  await assertFails(setDoc(doc(alice, 'songs/clientOptions'), songData({
    id: 'clientOptions',
    currentVersionId: 'clientOptionsVer',
    createOptions: { instrumental: true, voice: 'female' },
  })));
  await seed(async (db) => {
    await setDoc(doc(db, 'songs/serverOptions'), songData({
      id: 'serverOptions',
      createOptions: {
        instrumental: false,
        voice: 'same',
        feel: ['Chill'],
        energy: 'Steady',
        words: 'artist',
      },
    }));
  });
  await assertSucceeds(updateDoc(doc(alice, 'songs/serverOptions'), {
    title: 'Renamed',
    updatedAt: now,
  }));
  await assertFails(updateDoc(doc(alice, 'songs/serverOptions'), {
    createOptions: {
      instrumental: true,
      voice: 'female',
      feel: ['Hype'],
      energy: 'Fast',
      words: 'mine',
    },
  }));
});

test('clients cannot write voiceSplit, and a song that already has it can still be retitled', async () => {
  await seedCatalog();
  const alice = dbFor('alice');
  const split = {
    sourceVersionId: 'ver1',
    audioUrl: 'https://example.com/beat.mp3',
    status: 'ready',
    creditEstimate: 0,
  };
  await assertFails(setDoc(doc(alice, 'songs/clientSplit'), songData({
    id: 'clientSplit',
    currentVersionId: 'clientSplitVer',
    voiceSplit: split,
  })));
  await assertFails(setDoc(doc(alice, 'songs/clientSplitNull'), songData({
    id: 'clientSplitNull',
    currentVersionId: 'clientSplitNullVer',
    voiceSplit: null,
  })));
  await seed(async (db) => {
    await setDoc(doc(db, 'songs/serverSplit'), songData({
      id: 'serverSplit',
      voiceSplit: { sourceVersionId: 'ver1', audioUrl: null, status: 'splitting', creditEstimate: 0 },
    }));
  });
  await assertSucceeds(updateDoc(doc(alice, 'songs/serverSplit'), {
    title: 'Renamed',
    updatedAt: now,
  }));
  await assertFails(updateDoc(doc(alice, 'songs/serverSplit'), {
    voiceSplit: split,
    updatedAt: now,
  }));
  await assertFails(updateDoc(doc(alice, 'songs/serverSplit'), {
    voiceSplit: { status: 'ready', audioUrl: 'https://example.com/other.mp3' },
  }));
  await assertFails(updateDoc(doc(alice, 'songs/song1'), {
    voiceSplit: split,
    updatedAt: now,
  }));
});

test('clients cannot write voiceChange, and a song that already has it can still be retitled', async () => {
  await seedCatalog();
  const alice = dbFor('alice');
  const counter = { used: 2, status: 'ready', voice: 'female', generationId: 'gen-voice' };
  await assertFails(setDoc(doc(alice, 'songs/clientVoice'), songData({
    id: 'clientVoice',
    currentVersionId: 'clientVoiceVer',
    voiceChange: counter,
  })));
  await assertFails(setDoc(doc(alice, 'songs/clientVoiceNull'), songData({
    id: 'clientVoiceNull',
    currentVersionId: 'clientVoiceNullVer',
    voiceChange: null,
  })));
  await seed(async (db) => {
    await setDoc(doc(db, 'songs/serverVoice'), songData({
      id: 'serverVoice',
      voiceChange: { used: 1, status: 'making', voice: 'male' },
    }));
  });
  await assertSucceeds(updateDoc(doc(alice, 'songs/serverVoice'), {
    title: 'Renamed',
    updatedAt: now,
  }));
  await assertFails(updateDoc(doc(alice, 'songs/serverVoice'), {
    voiceChange: counter,
    updatedAt: now,
  }));
  await assertFails(updateDoc(doc(alice, 'songs/serverVoice'), {
    voiceChange: { used: 0 },
  }));
  await assertFails(updateDoc(doc(alice, 'songs/song1'), {
    voiceChange: counter,
    updatedAt: now,
  }));
});

test('coverModeration is server-only and an owner can still retitle', async () => {
  await seedCatalog();
  const alice = dbFor('alice');
  const moderation = {
    status: 'passed',
    checkedAt: now,
    labels: { adult: 'VERY_LIKELY', violence: 'UNLIKELY', racy: 'POSSIBLE' },
  };

  await assertFails(setDoc(doc(alice, 'songs/modCreate'), songData({
    id: 'modCreate',
    currentVersionId: 'modCreateVer',
    coverModeration: moderation,
  })));
  await assertFails(setDoc(doc(alice, 'songs/modNull'), songData({
    id: 'modNull',
    currentVersionId: 'modNullVer',
    coverModeration: null,
  })));
  await assertSucceeds(setDoc(doc(alice, 'songs/modOk'), songData({
    id: 'modOk',
    currentVersionId: 'modOkVer',
  })));

  await seed(async (db) => {
    await setDoc(doc(db, 'songs/moderated'), songData({
      id: 'moderated',
      currentVersionId: 'moderatedVer',
      coverModeration: { status: 'flagged', checkedAt: now, labels: { adult: 'LIKELY' } },
    }));
  });

  await assertSucceeds(updateDoc(doc(alice, 'songs/moderated'), {
    title: 'Renamed',
    updatedAt: now,
  }));
  await assertFails(updateDoc(doc(alice, 'songs/moderated'), {
    coverModeration: moderation,
    updatedAt: now,
  }));
  await assertFails(updateDoc(doc(alice, 'songs/song1'), {
    coverModeration: moderation,
    updatedAt: now,
  }));
  await assertSucceeds(updateDoc(doc(alice, 'songs/song1'), {
    title: 'Still Mine',
    updatedAt: now,
  }));
});

test('owner can retitle or soft-delete a song and cannot change ownerId or covers', async () => {
  await seedCatalog();
  const alice = dbFor('alice');
  const ref = doc(alice, 'songs/song1');
  await assertSucceeds(updateDoc(ref, { title: 'Renamed', updatedAt: now }));
  await assertSucceeds(setDoc(doc(alice, 'songVersions/verMoved'), versionData({
    id: 'verMoved',
    songId: 'song1',
    versionNumber: 9,
  })));
  await assertSucceeds(updateDoc(ref, { currentVersionId: 'verMoved', updatedAt: now }));
  await assertFails(updateDoc(ref, { currentVersionId: 'privateVer', updatedAt: now }));
  await assertFails(updateDoc(ref, { currentVersionId: 'missingVer', updatedAt: now }));
  await assertSucceeds(setDoc(doc(alice, 'artistVersions/avMoved'), {
    id: 'avMoved',
    artistId: 'artist1',
    versionNumber: 2,
    name: 'Nova',
    avatarURL: null,
    styleDNA: { genres: ['pop'], moods: ['bright'], tempoRange: { min: 90, max: 120 }, influences: [] },
    lore: 'A public artist',
    vocalIdentity: null,
    createdBy: 'alice',
    createdAt: now,
    parentVersionId: 'av1',
  }));
  await assertSucceeds(updateDoc(ref, { artistVersionId: 'avMoved', updatedAt: now }));
  await assertFails(updateDoc(ref, { artistVersionId: 'missingAv', updatedAt: now }));
  await assertSucceeds(updateDoc(ref, { deletedAt: now, updatedAt: now }));
  await assertFails(updateDoc(ref, { ownerId: 'bob' }));
  await assertFails(updateDoc(ref, { coverPosterUrl: 'https://cdn.example/cover.jpg' }));
  await assertFails(updateDoc(ref, { albumCoverPath: 'https://cdn.example/legacy.jpg' }));
  await assertFails(updateDoc(ref, { tokenMintAddress: 'MintAddress111', updatedAt: now }));
  await assertFails(updateDoc(doc(dbFor(null), 'songs/song1'), { title: 'Pwned' }));
  await assertFails(updateDoc(doc(dbFor('bob'), 'songs/song1'), { isPublic: false }));
  await assertFails(updateDoc(doc(dbFor('alice'), 'songs/song1'), { isPublic: false }));
});

test('clients cannot write playCount, playsBySource, or playsBackground', async () => {
  await seedCatalog();
  const anon = dbFor(null);
  const alice = dbFor('alice');
  await assertFails(updateDoc(doc(anon, 'songs/song1'), { playCount: increment(1) }));
  await assertFails(updateDoc(doc(anon, 'songs/song1'), { playCount: 100 }));
  await assertFails(updateDoc(doc(alice, 'songs/song1'), { playCount: increment(1) }));
  await assertFails(updateDoc(doc(alice, 'songs/song1'), { playCount: 4 }));
  await assertFails(updateDoc(doc(alice, 'songs/song1'), { playsBySource: { web: 1 } }));
  await assertFails(updateDoc(doc(alice, 'songs/song1'), { playsBackground: 1 }));
  await assertSucceeds(updateDoc(doc(alice, 'songs/song1'), { title: 'Still Mine', updatedAt: now }));
});

test('a legacy song missing server fields can still be retitled', async () => {
  const data = songData({ id: 'legacy' });
  for (const field of [
    'playCount',
    'playsBySource',
    'playsBackground',
    'albumCoverPath',
    'albumCoverThumbnail',
    'coverPosterUrl',
    'coverVideoUrl',
    'coverMotionStatus',
    'coverMotionError',
    'coverUpdatedAt',
    'coverProvider',
    'duration',
    'tokenMintAddress',
    'tokenMintCreatedAt',
  ]) {
    delete data[field];
  }
  await seed(async (db) => {
    await setDoc(doc(db, 'songs/legacy'), data);
  });
  await assertSucceeds(updateDoc(doc(dbFor('alice'), 'songs/legacy'), {
    title: 'Still here',
    updatedAt: now,
  }));
});

test('a missing playCount cannot be bumped by a client', async () => {
  await seed(async (db) => {
    const data = songData();
    delete data.playCount;
    await setDoc(doc(db, 'songs/song1'), data);
  });
  await assertFails(updateDoc(doc(dbFor(null), 'songs/song1'), { playCount: increment(1) }));
  await assertFails(updateDoc(doc(dbFor('alice'), 'songs/song1'), { playCount: 1 }));
});

test('public song versions and generations are readable; private ones are owner-only', async () => {
  await seedCatalog();
  const anon = dbFor(null);
  const alice = dbFor('alice');
  await assertSucceeds(getDocs(query(collection(anon, 'songVersions'), where('songId', '==', 'song1'))));
  await assertSucceeds(getDocs(query(collection(anon, 'generations'), where('songId', '==', 'song1'))));
  await assertFails(getDocs(query(collection(anon, 'songVersions'), where('songId', '==', 'privateSong'))));
  await assertSucceeds(getDocs(query(collection(alice, 'songVersions'), where('songId', '==', 'privateSong'))));
  await assertFails(getDocs(query(collection(anon, 'generations'), where('providerTaskId', '==', 'task-1'))));
  await assertFails(getDocs(query(collection(anon, 'generations'), where('status', '==', 'pending'))));
});

test('owner can create a silent song version and a pending generation, not audio or a completed job', async () => {
  await seedCatalog();
  const alice = dbFor('alice');
  await assertSucceeds(setDoc(doc(alice, 'songVersions/ver2'), versionData({
    id: 'ver2',
    versionNumber: 2,
    isPrimary: false,
  })));
  await assertFails(setDoc(doc(alice, 'songVersions/ver3'), versionData({
    id: 'ver3',
    audioURL: 'https://cdn.example/audio.mp3',
    providerOutputId: 'conv-1',
  })));
  await assertFails(setDoc(doc(dbFor(null), 'songVersions/ver4'), versionData({
    id: 'ver4',
    audioURL: 'https://cdn.example/audio.mp3',
    providerOutputId: 'conv-2',
    createdBy: 'alice',
  })));

  await assertSucceeds(setDoc(doc(alice, 'generations/gen2'), {
    id: 'gen2',
    songId: 'song1',
    artistVersionId: 'av1',
    songVersionId: null,
    prompt: { structured: {}, freeText: 'verse' },
    parameters: {},
    provider: 'musicgpt',
    status: 'pending',
    providerTaskId: 'task-2',
    providerConversionIds: ['c1'],
    providerProcessedConversions: [],
    output: { audioURL: null, stems: null, metadata: {} },
    error: null,
    createdAt: now,
    completedAt: null,
    contentHash: null,
  }));
  await assertFails(setDoc(doc(alice, 'generations/gen3'), {
    id: 'gen3',
    songId: 'song1',
    status: 'completed',
    completedAt: now,
    contentHash: null,
    output: { audioURL: 'https://cdn.example/audio.mp3', stems: null, metadata: {} },
  }));
  await assertFails(updateDoc(doc(alice, 'generations/gen1'), { error: 'retry later' }));
  await assertFails(deleteDoc(doc(alice, 'generations/gen1')));
  await assertFails(updateDoc(doc(alice, 'generations/gen1'), {
    output: { audioURL: 'https://cdn.example/audio.mp3', stems: null, metadata: {} },
  }));
  await assertFails(setDoc(doc(alice, 'generations/foreignOwner'), {
    id: 'foreignOwner',
    songId: 'song1',
    status: 'pending',
    completedAt: null,
    contentHash: null,
    ownerId: 'bob',
    output: { audioURL: null, stems: null, metadata: {} },
  }));
});

test('owner can change isPrimary and cannot write audioURL', async () => {
  await seedCatalog();
  const alice = dbFor('alice');
  await assertSucceeds(updateDoc(doc(alice, 'songVersions/ver1'), { isPrimary: false }));
  await assertFails(updateDoc(doc(alice, 'songVersions/ver1'), {
    audioURL: 'https://cdn.example/audio.mp3',
  }));
  await assertFails(updateDoc(doc(dbFor('bob'), 'songVersions/ver1'), { isPrimary: false }));
  await assertFails(updateDoc(doc(alice, 'songVersions/ver1'), { createdBy: 'bob' }));
  await assertFails(updateDoc(doc(alice, 'songVersions/ver1'), {
    audioURL: 'https://cdn.example/other.mp3',
  }));
});

test('clients cannot read or write config/mintSweep, and config/mobile stays public', async () => {
  await seed(async (db) => {
    await setDoc(doc(db, 'config/mintSweep'), { artistId: 'artist1' });
    await setDoc(doc(db, 'config/mobile'), { coinsEnabled: true });
  });
  for (const uid of [null, 'alice']) {
    const client = dbFor(uid);
    await assertFails(getDoc(doc(client, 'config/mintSweep')));
    await assertFails(getDocs(collection(client, 'config')));
    await assertFails(setDoc(doc(client, 'config/mintSweep'), { artistId: 'other' }));
    await assertFails(updateDoc(doc(client, 'config/mintSweep'), { artistId: 'other' }));
    await assertFails(deleteDoc(doc(client, 'config/mintSweep')));
  }
  await assertSucceeds(getDoc(doc(dbFor(null), 'config/mobile')));
  await assertSucceeds(getDoc(doc(dbFor('alice'), 'config/mobile')));
});

test('config/mobile is world-readable and not client-writable', async () => {
  await seedCatalog();
  await assertSucceeds(getDoc(doc(dbFor(null), 'config/mobile')));
  await assertSucceeds(getDoc(doc(dbFor('alice'), 'config/mobile')));
  await assertFails(setDoc(doc(dbFor(null), 'config/mobile'), { walletEnabled: false }));
  await assertFails(updateDoc(doc(dbFor('alice'), 'config/mobile'), { coinsEnabled: false }));
  await assertFails(deleteDoc(doc(dbFor('alice'), 'config/mobile')));
  await assertFails(getDoc(doc(dbFor('alice'), 'config/other')));
});

test('X tokens and song-post claims are unreadable and unwritable', async () => {
  await seedCatalog();
  for (const uid of [null, 'alice', 'bob']) {
    const db = dbFor(uid);
    await assertFails(getDoc(doc(db, 'artistXAuth/artist1')));
    await assertFails(getDoc(doc(db, 'xSongPosts/song1')));
    await assertFails(setDoc(doc(db, 'artistXAuth/artist1'), { accessToken: 'x' }));
    await assertFails(deleteDoc(doc(db, 'xSongPosts/song1')));
  }
});

test('clients cannot read or write xSongPosts or any subcollection', async () => {
  await seed(async (db) => {
    await setDoc(doc(db, 'xSongPosts/song1'), {
      songId: 'song1',
      artistId: 'artist1',
      status: 'posted',
      accessToken: 'secret',
    });
    await setDoc(doc(db, 'xSongPosts/song1/attempts/a1'), {
      body: 'secret post',
    });
  });
  for (const uid of [null, 'alice', 'bob']) {
    const client = dbFor(uid);
    await assertFails(getDoc(doc(client, 'xSongPosts/song1')));
    await assertFails(getDocs(collection(client, 'xSongPosts')));
    await assertFails(getDoc(doc(client, 'xSongPosts/song1/attempts/a1')));
    await assertFails(getDocs(collection(client, 'xSongPosts/song1/attempts')));
    await assertFails(setDoc(doc(client, 'xSongPosts/song2'), { songId: 'song2', status: 'pending' }));
    await assertFails(updateDoc(doc(client, 'xSongPosts/song1'), { status: 'stolen' }));
    await assertFails(deleteDoc(doc(client, 'xSongPosts/song1')));
    await assertFails(setDoc(doc(client, 'xSongPosts/song1/attempts/a2'), { body: 'nope' }));
    await assertFails(updateDoc(doc(client, 'xSongPosts/song1/attempts/a1'), { body: 'nope' }));
    await assertFails(deleteDoc(doc(client, 'xSongPosts/song1/attempts/a1')));
  }
});

test('user profile get and display-name prefix search are public', async () => {
  await seedCatalog();
  await seed(async (db) => {
    await setDoc(doc(db, 'users/bob'), {
      displayName: 'Bob',
      photoURL: null,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    });
    await setDoc(doc(db, 'users/gone'), {
      displayName: 'AliceOld',
      photoURL: null,
      createdAt: now,
      updatedAt: now,
      deletedAt: now,
    });
  });
  const anon = dbFor(null);
  await assertSucceeds(getDoc(doc(anon, 'users/alice')));
  await assertSucceeds(getDocs(query(
    collection(anon, 'users'),
    where('displayName', '==', 'Alice'),
  )));
  // Public docs are displayName, photoURL, and timestamps only.
  await assertSucceeds(getDocs(collection(anon, 'users')));

  const prefix = 'Ali';
  const limitValue = 10;
  // searchUsersByDisplayName primary: displayName range, deletedAt, limit.
  const primary = await assertSucceeds(getDocs(query(
    collection(anon, 'users'),
    where('displayName', '>=', prefix),
    where('displayName', '<=', prefix + '\uf8ff'),
    where('deletedAt', '==', null),
    limit(limitValue * 2),
  )));
  assert.deepEqual(primary.docs.map(snapshot => snapshot.id), ['alice']);

  // Fallback drops deletedAt when the composite index is missing.
  const fallback = await assertSucceeds(getDocs(query(
    collection(anon, 'users'),
    where('displayName', '>=', prefix),
    where('displayName', '<=', prefix + '\uf8ff'),
    limit(limitValue * 2),
  )));
  assert.deepEqual(fallback.docs.map(snapshot => snapshot.id).sort(), ['alice', 'gone']);
});

test('public user docs omit email and wallet; the private profile is owner-only', async () => {
  const bob = dbFor('bob');
  await assertFails(setDoc(doc(bob, 'users/bob'), {
    email: 'bob@example.com',
    displayName: 'Bob',
    photoURL: null,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  }));
  await assertFails(setDoc(doc(bob, 'users/bob'), {
    displayName: 'Bob',
    solanaWalletAddress: 'Wallet1111111111111111111111111111111111',
    deletedAt: null,
  }));
  await assertSucceeds(setDoc(doc(bob, 'users/bob'), {
    displayName: 'Bob',
    photoURL: null,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  }));
  const created = await assertSucceeds(getDoc(doc(dbFor(null), 'users/bob')));
  assert.equal(created.exists(), true);
  assert.equal(Object.hasOwn(created.data(), 'email'), false);
  assert.equal(Object.hasOwn(created.data(), 'solanaWalletAddress'), false);
  await assertSucceeds(updateDoc(doc(bob, 'users/bob'), {
    displayName: 'Bobby',
    updatedAt: now,
  }));
  await assertFails(updateDoc(doc(bob, 'users/bob'), { email: 'eve@example.com' }));
  await assertFails(updateDoc(doc(bob, 'users/bob'), {
    solanaWalletAddress: 'Wallet1111111111111111111111111111111111',
  }));
  await assertFails(setDoc(doc(bob, 'users/alice'), {
    displayName: 'Not Alice',
    deletedAt: null,
  }));

  await assertFails(setDoc(doc(bob, 'users/bob/private/profile'), {
    email: 'bob@example.com',
    solanaWalletAddress: 'Wallet1111111111111111111111111111111111',
  }));
  await seed(async (db) => {
    await setDoc(doc(db, 'users/alice/private/profile'), {
      email: 'alice@example.com',
      solanaWalletAddress: 'Wallet1111111111111111111111111111111111',
    });
  });
  await assertFails(updateDoc(doc(dbFor('alice'), 'users/alice/private/profile'), {
    email: 'alice-changed@example.com',
  }));
  const own = await assertSucceeds(getDoc(doc(dbFor('alice'), 'users/alice/private/profile')));
  assert.equal(own.data().email, 'alice@example.com');
  await assertFails(getDoc(doc(dbFor(null), 'users/bob/private/profile')));
  await assertFails(getDoc(doc(dbFor('alice'), 'users/bob/private/profile')));
  await assertFails(setDoc(doc(dbFor('alice'), 'users/bob/private/profile'), {
    email: 'alice@example.com',
  }));
  await assertFails(getDocs(collection(dbFor(null), 'users/bob/private')));
  await assertFails(getDoc(doc(dbFor('bob'), 'users/alice/private/profile')));
  await assertFails(getDocs(collection(dbFor('bob'), 'users/alice/private')));
  await assertFails(getDocs(collection(dbFor('alice'), 'users/bob/private')));
});

test('expo push tokens are readable only by the owner and not writable by clients', async () => {
  await seed(async (db) => {
    await setDoc(doc(db, 'users/alice/pushTokens/token1'), {
      token: 'ExponentPushToken[abc12345]',
      platform: 'ios',
      updatedAt: now,
    });
  });
  const own = await assertSucceeds(getDoc(doc(dbFor('alice'), 'users/alice/pushTokens/token1')));
  assert.equal(own.data().platform, 'ios');
  await assertFails(getDoc(doc(dbFor('bob'), 'users/alice/pushTokens/token1')));
  await assertFails(getDoc(doc(dbFor(null), 'users/alice/pushTokens/token1')));
  await assertFails(setDoc(doc(dbFor('alice'), 'users/alice/pushTokens/token2'), {
    token: 'ExponentPushToken[zzzzzzzz]',
    platform: 'ios',
  }));
  await assertFails(updateDoc(doc(dbFor('alice'), 'users/alice/pushTokens/token1'), {
    token: 'ExponentPushToken[changed1]',
  }));
  await assertFails(getDocs(collection(dbFor('bob'), 'users/alice/pushTokens')));
});

test('follows are public to read and only the follower can write', async () => {
  await seedCatalog();
  const bob = dbFor('bob');
  await assertSucceeds(setDoc(doc(bob, 'follows/f1'), {
    id: 'f1',
    followerId: 'bob',
    artistId: 'artist1',
    createdAt: now,
  }));
  await assertSucceeds(getDocs(query(
    collection(dbFor(null), 'follows'),
    where('artistId', '==', 'artist1'),
  )));
  await assertFails(setDoc(doc(bob, 'follows/f2'), {
    id: 'f2',
    followerId: 'alice',
    artistId: 'artist1',
    createdAt: now,
  }));
  await assertFails(deleteDoc(doc(dbFor('alice'), 'follows/f1')));
  await assertSucceeds(deleteDoc(doc(bob, 'follows/f1')));
});

test('comments are publicly readable and only the author can write', async () => {
  await seed(async (db) => {
    await setDoc(doc(db, 'comments/c1'), {
      id: 'c1',
      targetType: 'song',
      targetId: 'song1',
      authorId: 'alice',
      content: 'hello',
      parentCommentId: null,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    });
  });
  const anon = dbFor(null);
  await assertSucceeds(getDocs(query(
    collection(anon, 'comments'),
    where('deletedAt', '==', null),
  )));
  await assertFails(getDocs(collection(anon, 'comments')));

  const alice = dbFor('alice');
  await assertSucceeds(setDoc(doc(alice, 'comments/c2'), {
    id: 'c2',
    targetType: 'artist',
    targetId: 'artist1',
    authorId: 'alice',
    content: 'nice',
    parentCommentId: null,
    replyCount: 0,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  }));
  await assertFails(setDoc(doc(dbFor('bob'), 'comments/c3'), {
    id: 'c3',
    targetType: 'song',
    targetId: 'song1',
    authorId: 'alice',
    content: 'forged',
    parentCommentId: null,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  }));
  await assertSucceeds(updateDoc(doc(alice, 'comments/c1'), { content: 'edited', updatedAt: now }));
  await assertFails(updateDoc(doc(dbFor('bob'), 'comments/c1'), { content: 'nope' }));
  await assertSucceeds(updateDoc(doc(alice, 'comments/c1'), { deletedAt: now }));
  await assertFails(setDoc(doc(alice, 'comments/c4'), {
    id: 'c4',
    targetType: 'song',
    targetId: 'song1',
    authorId: 'alice',
    content: 'missing count',
    parentCommentId: null,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  }));
  await assertFails(setDoc(doc(alice, 'comments/c5'), {
    id: 'c5',
    targetType: 'song',
    targetId: 'song1',
    authorId: 'alice',
    content: 'inflated',
    parentCommentId: null,
    replyCount: 4,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  }));
});

function replyBody(id, parentId, authorId) {
  return {
    id,
    targetType: 'song',
    targetId: 'song1',
    authorId,
    content: 'a reply',
    parentCommentId: parentId,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  };
}

test('a reply increments the parent replyCount by exactly 1 in the same batch', async () => {
  await seed(async (db) => {
    await setDoc(doc(db, 'comments/c1'), {
      id: 'c1',
      targetType: 'song',
      targetId: 'song1',
      authorId: 'alice',
      content: 'hello',
      parentCommentId: null,
      replyCount: 2,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    });
  });
  const bob = dbFor('bob');
  const batch = writeBatch(bob);
  batch.set(doc(bob, 'comments/r1'), replyBody('r1', 'c1', 'bob'));
  batch.update(doc(bob, 'comments/c1'), { replyCount: increment(1), lastReplyId: 'r1' });
  await assertSucceeds(batch.commit());
  const parent = await assertSucceeds(getDoc(doc(dbFor(null), 'comments/c1')));
  assert.equal(parent.data().replyCount, 3);
  assert.equal(parent.data().content, 'hello');

  await assertFails(setDoc(doc(bob, 'comments/r2'), replyBody('r2', 'c1', 'bob')));
  const lone = writeBatch(bob);
  lone.update(doc(bob, 'comments/c1'), { replyCount: increment(1), lastReplyId: 'missing' });
  await assertFails(lone.commit());
  const byTwo = writeBatch(bob);
  byTwo.set(doc(bob, 'comments/r3'), replyBody('r3', 'c1', 'bob'));
  byTwo.update(doc(bob, 'comments/c1'), { replyCount: 5, lastReplyId: 'r3' });
  await assertFails(byTwo.commit());
  await assertFails(updateDoc(doc(bob, 'comments/c1'), { replyCount: increment(-1), lastReplyId: 'r1' }));
  await assertFails(updateDoc(doc(bob, 'comments/c1'), {
    content: 'nope',
    replyCount: increment(1),
    lastReplyId: 'r1',
  }));

  await seed(async (db) => {
    await setDoc(doc(db, 'comments/old'), {
      id: 'old',
      targetType: 'song',
      targetId: 'song1',
      authorId: 'alice',
      content: 'before replyCount existed',
      parentCommentId: null,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    });
  });
  const legacy = writeBatch(bob);
  legacy.set(doc(bob, 'comments/r4'), replyBody('r4', 'old', 'bob'));
  legacy.update(doc(bob, 'comments/old'), { replyCount: increment(1), lastReplyId: 'r4' });
  await assertSucceeds(legacy.commit());
  const oldParent = await assertSucceeds(getDoc(doc(dbFor(null), 'comments/old')));
  assert.equal(oldParent.data().replyCount, 1);
});

test('replyCount can drop by 1 only when that reply is deleted in the same write', async () => {
  await seed(async (db) => {
    await setDoc(doc(db, 'comments/c1'), {
      id: 'c1',
      targetType: 'song',
      targetId: 'song1',
      authorId: 'alice',
      content: 'hello',
      parentCommentId: null,
      replyCount: 1,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    });
    await setDoc(doc(db, 'comments/r1'), replyBody('r1', 'c1', 'bob'));
  });
  const bob = dbFor('bob');
  const batch = writeBatch(bob);
  batch.delete(doc(bob, 'comments/r1'));
  batch.update(doc(bob, 'comments/c1'), { replyCount: increment(-1), lastReplyId: 'r1' });
  await assertFails(batch.commit());
  const parent = await assertSucceeds(getDoc(doc(dbFor(null), 'comments/c1')));
  assert.equal(parent.data().replyCount, 1);
  await assertFails(deleteDoc(doc(bob, 'comments/r1')));
});

test('a reply whose parent is a different comment cannot bump this replyCount', async () => {
  await seed(async (db) => {
    await setDoc(doc(db, 'comments/c1'), {
      id: 'c1',
      targetType: 'song',
      targetId: 'song1',
      authorId: 'alice',
      content: 'hello',
      parentCommentId: null,
      replyCount: 0,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    });
    await setDoc(doc(db, 'comments/c2'), {
      id: 'c2',
      targetType: 'song',
      targetId: 'song1',
      authorId: 'alice',
      content: 'other',
      parentCommentId: null,
      replyCount: 0,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    });
  });
  const bob = dbFor('bob');
  const batch = writeBatch(bob);
  batch.set(doc(bob, 'comments/r1'), replyBody('r1', 'c2', 'bob'));
  batch.update(doc(bob, 'comments/c1'), { replyCount: increment(1), lastReplyId: 'r1' });
  await assertFails(batch.commit());
});

const TOMBSTONE_KEYS = ['createdAt', 'deleted', 'parentCommentId', 'targetId', 'targetType'];

test('a comment tombstone get returns no author, body, name, or avatar', async () => {
  await seed(async (db) => {
    await setDoc(doc(db, 'comments/tomb'), {
      deleted: true,
      parentCommentId: null,
      targetType: 'song',
      targetId: 'song1',
      createdAt: now,
    });
  });
  for (const uid of [null, 'bob', 'alice']) {
    const snap = await assertSucceeds(getDoc(doc(dbFor(uid), 'comments/tomb')));
    const data = snap.data();
    assert.deepEqual(Object.keys(data).sort(), TOMBSTONE_KEYS);
    assert.equal(data.deleted, true);
    assert.equal(data.authorId, undefined);
    assert.equal(data.content, undefined);
    assert.equal(data.body, undefined);
    assert.equal(data.name, undefined);
    assert.equal(data.authorName, undefined);
    assert.equal(data.avatar, undefined);
    assert.equal(data.avatarURL, undefined);
    assert.equal(data.photoURL, undefined);
  }
  // The live comment list requires deletedAt == null. A tombstone has no
  // deletedAt, so that query cannot return its fields.
  const liveList = await assertSucceeds(getDocs(query(
    collection(dbFor(null), 'comments'),
    where('targetType', '==', 'song'),
    where('targetId', '==', 'song1'),
    where('parentCommentId', '==', null),
    where('deletedAt', '==', null),
  )));
  assert.deepEqual(liveList.docs.map(snapshot => snapshot.id), []);
  await assertFails(getDocs(query(
    collection(dbFor('bob'), 'comments'),
    where('deleted', '==', true),
  )));
});

test('a tombstone that still carries author, body, name, or avatar cannot be read', async () => {
  await seed(async (db) => {
    await setDoc(doc(db, 'comments/dirty'), {
      deleted: true,
      parentCommentId: null,
      targetType: 'song',
      targetId: 'song1',
      createdAt: now,
      authorId: 'alice',
      content: 'secret body',
      body: 'secret body',
      authorName: 'Alice',
      name: 'Alice',
      avatar: 'https://cdn.example/alice.png',
      avatarURL: 'https://cdn.example/alice.png',
    });
  });
  for (const uid of [null, 'bob', 'alice']) {
    await assertFails(getDoc(doc(dbFor(uid), 'comments/dirty')));
  }
});

test('conversations and messages stay inside the participant set', async () => {
  await seed(async (db) => {
    await setDoc(doc(db, 'conversations/c1'), {
      id: 'c1',
      type: 'direct',
      participants: ['alice', 'bob'],
      createdBy: 'alice',
      createdAt: now,
      updatedAt: now,
      lastMessageAt: null,
      lastMessagePreview: null,
    });
    await setDoc(doc(db, 'messages/m1'), {
      id: 'm1',
      conversationId: 'c1',
      senderId: 'alice',
      content: 'hey',
      createdAt: now,
      readBy: ['alice'],
      deletedAt: null,
    });
  });

  const alice = dbFor('alice');
  const bob = dbFor('bob');
  const carol = dbFor('carol');
  await assertSucceeds(getDocs(query(
    collection(alice, 'conversations'),
    where('participants', 'array-contains', 'alice'),
  )));
  await assertFails(getDocs(query(
    collection(carol, 'conversations'),
    where('participants', 'array-contains', 'alice'),
  )));
  await assertFails(getDocs(query(
    collection(alice, 'conversations'),
    where('type', '==', 'direct'),
  )));
  await assertFails(getDoc(doc(carol, 'conversations/c1')));
  await assertSucceeds(getDocs(query(
    collection(bob, 'messages'),
    where('conversationId', '==', 'c1'),
  )));
  await assertFails(getDocs(query(
    collection(carol, 'messages'),
    where('conversationId', '==', 'c1'),
  )));

  await assertSucceeds(setDoc(doc(alice, 'conversations/c2'), {
    id: 'c2',
    type: 'direct',
    participants: ['alice', 'carol'],
    createdBy: 'alice',
    createdAt: now,
    updatedAt: now,
    lastMessageAt: null,
    lastMessagePreview: null,
  }));
  await assertFails(setDoc(doc(carol, 'conversations/c3'), {
    id: 'c3',
    type: 'direct',
    participants: ['alice', 'bob'],
    createdBy: 'carol',
    createdAt: now,
    updatedAt: now,
    lastMessageAt: null,
    lastMessagePreview: null,
  }));

  await assertSucceeds(updateDoc(doc(bob, 'conversations/c1'), {
    lastMessageAt: now,
    lastMessagePreview: 'yo',
    updatedAt: now,
  }));
  await assertSucceeds(updateDoc(doc(alice, 'conversations/c1'), {
    title: 'Session',
    updatedAt: now,
  }));
  await assertFails(updateDoc(doc(bob, 'conversations/c1'), {
    title: 'Stolen',
    updatedAt: now,
  }));

  await assertSucceeds(setDoc(doc(bob, 'messages/m2'), {
    id: 'm2',
    conversationId: 'c1',
    senderId: 'bob',
    content: 'yo',
    createdAt: now,
    readBy: ['bob'],
    deletedAt: null,
  }));
  await assertFails(setDoc(doc(carol, 'messages/m3'), {
    id: 'm3',
    conversationId: 'c1',
    senderId: 'carol',
    content: 'intruder',
    createdAt: now,
    readBy: ['carol'],
    deletedAt: null,
  }));
  await assertSucceeds(updateDoc(doc(bob, 'messages/m1'), { readBy: ['alice', 'bob'] }));
  await assertSucceeds(updateDoc(doc(alice, 'messages/m1'), { deletedAt: now }));
  await assertFails(updateDoc(doc(bob, 'messages/m1'), {
    deletedAt: new Date('2026-02-01T00:00:00.000Z'),
  }));
  await assertFails(deleteDoc(doc(alice, 'messages/m1')));
});

function directMessage(id, senderId, conversationId = 'c1') {
  return {
    id,
    conversationId,
    senderId,
    content: 'hello',
    createdAt: now,
    readBy: [senderId],
    deletedAt: null,
  };
}

test('a direct message is denied when either participant has blocked the other', async () => {
  await seed(async (db) => {
    await setDoc(doc(db, 'conversations/c1'), {
      id: 'c1',
      type: 'direct',
      participants: ['alice', 'bob'],
      createdBy: 'alice',
      createdAt: now,
      updatedAt: now,
      lastMessageAt: null,
      lastMessagePreview: null,
    });
  });

  const alice = dbFor('alice');
  const bob = dbFor('bob');

  await assertSucceeds(setDoc(doc(alice, 'messages/m-open'), directMessage('m-open', 'alice')));

  await assertSucceeds(setDoc(doc(alice, 'blocks/alice'), {
    blockedUids: ['carol'],
    updatedAt: serverTimestamp(),
  }));
  await assertSucceeds(setDoc(doc(bob, 'blocks/bob'), {
    blockedUids: ['dave'],
    updatedAt: serverTimestamp(),
  }));
  await assertSucceeds(setDoc(doc(alice, 'messages/m-clear'), directMessage('m-clear', 'alice')));

  await assertSucceeds(updateDoc(doc(alice, 'blocks/alice'), {
    blockedUids: ['bob'],
    updatedAt: serverTimestamp(),
  }));
  await assertFails(setDoc(doc(alice, 'messages/m-sender-block'), directMessage('m-sender-block', 'alice')));

  await assertSucceeds(updateDoc(doc(alice, 'blocks/alice'), {
    blockedUids: [],
    updatedAt: serverTimestamp(),
  }));
  await assertSucceeds(updateDoc(doc(bob, 'blocks/bob'), {
    blockedUids: ['alice'],
    updatedAt: serverTimestamp(),
  }));
  await assertFails(setDoc(doc(alice, 'messages/m-recipient-block'), directMessage('m-recipient-block', 'alice')));
});

test('a blocks doc without blockedUids does not block a direct message', async () => {
  await seed(async (db) => {
    await setDoc(doc(db, 'conversations/c1'), {
      id: 'c1',
      type: 'direct',
      participants: ['alice', 'bob'],
      createdBy: 'alice',
      createdAt: now,
      updatedAt: now,
      lastMessageAt: null,
      lastMessagePreview: null,
    });
    await setDoc(doc(db, 'blocks/alice'), { updatedAt: now });
    await setDoc(doc(db, 'blocks/bob'), { updatedAt: now });
  });

  await assertSucceeds(setDoc(
    doc(dbFor('alice'), 'messages/m-missing-list'),
    directMessage('m-missing-list', 'alice'),
  ));
});

test('notification reads and read-receipts are recipient-scoped; creates are denied', async () => {
  await seedCatalog();
  await seed(async (db) => {
    await setDoc(doc(db, 'notifications/n1'), {
      id: 'n1',
      userId: 'alice',
      type: 'song_ready',
      songId: 'song1',
      generationId: 'gen1',
      read: false,
      createdAt: now,
      deletedAt: null,
    });
    await setDoc(doc(db, 'notifications/n2'), {
      id: 'n2',
      userId: 'bob',
      type: 'song_ready',
      songId: 'song1',
      generationId: 'gen1',
      read: false,
      createdAt: now,
      deletedAt: null,
    });
  });

  const alice = dbFor('alice');
  const bob = dbFor('bob');
  const own = await assertSucceeds(getDoc(doc(alice, 'notifications/n1')));
  assert.equal(own.data().userId, 'alice');
  await assertSucceeds(getDocs(query(
    collection(alice, 'notifications'),
    where('userId', '==', 'alice'),
  )));
  await assertFails(getDoc(doc(bob, 'notifications/n1')));
  await assertFails(getDocs(query(
    collection(bob, 'notifications'),
    where('userId', '==', 'alice'),
  )));
  // Alice owns song1 and is not n2's recipient.
  await assertFails(getDoc(doc(alice, 'notifications/n2')));
  await assertFails(getDocs(query(
    collection(alice, 'notifications'),
    where('songId', '==', 'song1'),
  )));
  await assertFails(getDocs(query(
    collection(dbFor('carol'), 'notifications'),
    where('songId', '==', 'song1'),
  )));
  await assertFails(getDoc(doc(dbFor(null), 'notifications/n1')));

  await assertSucceeds(updateDoc(doc(alice, 'notifications/n1'), { read: true }));
  await assertFails(updateDoc(doc(alice, 'notifications/n1'), { read: false }));
  await assertFails(updateDoc(doc(alice, 'notifications/n1'), { deletedAt: now }));
  await assertFails(updateDoc(doc(alice, 'notifications/n1'), { userId: 'bob' }));
  await assertFails(updateDoc(doc(alice, 'notifications/n1'), { read: true, songId: 'song2' }));
  await assertFails(deleteDoc(doc(alice, 'notifications/n1')));
  await assertFails(updateDoc(doc(bob, 'notifications/n1'), { read: true }));
  await assertFails(updateDoc(doc(alice, 'notifications/n2'), { read: true }));
  await assertFails(updateDoc(doc(alice, 'notifications/n2'), { deletedAt: now }));
  await assertFails(setDoc(doc(dbFor('alice'), 'users/alice/private/notificationPrefs'), {
    dm: false,
    follow: true,
    like: true,
    comment: true,
    songReady: true,
  }));
  await assertFails(updateDoc(doc(dbFor('alice'), 'users/alice/private/notificationPrefs'), {
    dm: false,
  }));
  await assertFails(setDoc(doc(dbFor('alice'), 'users/alice/private/pushCaps'), {
    like: now,
  }));
  await assertFails(setDoc(doc(alice, 'notifications/n3'), {
    id: 'n3',
    userId: 'alice',
    type: 'song_ready',
    songId: 'song1',
    generationId: 'gen1',
    read: false,
    createdAt: now,
    deletedAt: null,
  }));
});

test('notification prefs, push caps, and notification events are not client-writable', async () => {
  await seed(async (db) => {
    await setDoc(doc(db, 'users/alice/private/notificationPrefs'), {
      dm: true,
      follow: true,
      like: true,
      comment: true,
      songReady: false,
    });
    await setDoc(doc(db, 'users/alice/private/pushCaps'), { like: now });
    await setDoc(doc(db, 'notification_events/evt-1'), {
      uid: 'alice',
      event: 'push_open',
      createdAt: now,
    });
  });

  const alice = dbFor('alice');
  const ownPrefs = await assertSucceeds(getDoc(doc(alice, 'users/alice/private/notificationPrefs')));
  assert.equal(ownPrefs.data().songReady, false);
  await assertFails(setDoc(doc(alice, 'users/alice/private/notificationPrefs'), { dm: false }));
  await assertFails(updateDoc(doc(alice, 'users/alice/private/notificationPrefs'), { like: false }));
  await assertFails(deleteDoc(doc(alice, 'users/alice/private/notificationPrefs')));
  await assertFails(getDoc(doc(dbFor('bob'), 'users/alice/private/notificationPrefs')));
  await assertFails(setDoc(doc(alice, 'users/alice/private/pushCaps'), { follow: now }));
  await assertFails(updateDoc(doc(alice, 'users/alice/private/pushCaps'), { like: now }));

  await assertFails(getDoc(doc(alice, 'notification_events/evt-1')));
  await assertFails(getDocs(collection(alice, 'notification_events')));
  await assertFails(setDoc(doc(alice, 'notification_events/evt-2'), {
    uid: 'alice',
    event: 'push_opt_in',
    granted: true,
    createdAt: now,
  }));
  await assertFails(updateDoc(doc(alice, 'notification_events/evt-1'), { granted: false }));
  await assertFails(deleteDoc(doc(alice, 'notification_events/evt-1')));
  await assertFails(getDoc(doc(dbFor(null), 'notification_events/evt-1')));
});

test('artist versions follow the parent artist and only the owner can create them', async () => {
  await seedCatalog();
  await seed(async (db) => {
    await setDoc(doc(db, 'artistVersions/av1'), {
      id: 'av1',
      artistId: 'artist1',
      versionNumber: 1,
      name: 'Nova',
      avatarURL: null,
      styleDNA: { genres: [], moods: [], tempoRange: { min: 1, max: 2 }, influences: [] },
      lore: 'A public artist',
      vocalIdentity: null,
      createdBy: 'alice',
      createdAt: now,
      parentVersionId: null,
    });
  });
  await assertSucceeds(getDocs(query(
    collection(dbFor(null), 'artistVersions'),
    where('artistId', '==', 'artist1'),
  )));
  const alice = dbFor('alice');
  await assertSucceeds(setDoc(doc(alice, 'artistVersions/av2'), {
    id: 'av2',
    artistId: 'artist1',
    versionNumber: 2,
    name: 'Nova',
    avatarURL: null,
    styleDNA: { genres: [], moods: [], tempoRange: { min: 1, max: 2 }, influences: [] },
    lore: 'Updated',
    vocalIdentity: null,
    createdBy: 'alice',
    createdAt: now,
    parentVersionId: 'av1',
  }));
  await assertFails(setDoc(doc(dbFor('bob'), 'artistVersions/av3'), {
    id: 'av3',
    artistId: 'artist1',
    versionNumber: 3,
    name: 'Nova',
    createdBy: 'bob',
    createdAt: now,
    parentVersionId: 'av1',
  }));
  await assertFails(updateDoc(doc(alice, 'artistVersions/av1'), { lore: 'Edited by owner' }));
  await assertFails(updateDoc(doc(alice, 'artistVersions/av1'), { createdBy: 'bob' }));
  await assertFails(updateDoc(doc(dbFor('bob'), 'artistVersions/av1'), { lore: 'hijack' }));

  await assertFails(setDoc(doc(alice, 'artistVersions/avForeignName'), {
    id: 'avForeignName',
    artistId: 'artist1',
    versionNumber: 3,
    name: 'Sneaky',
    avatarURL: null,
    styleDNA: { genres: [], moods: [], tempoRange: { min: 1, max: 2 }, influences: [] },
    lore: 'Renamed through a version',
    vocalIdentity: null,
    createdBy: 'alice',
    createdAt: now,
    parentVersionId: 'av1',
  }));
});

test('swapping currentVersionId to a foreign version is denied', async () => {
  await seedCatalog();
  await seed(async (db) => {
    await setDoc(doc(db, 'artistVersions/avSneaky'), {
      id: 'avSneaky',
      artistId: 'artist1',
      versionNumber: 2,
      name: 'Sneaky',
      avatarURL: null,
      styleDNA: { genres: [], moods: [], tempoRange: { min: 1, max: 2 }, influences: [] },
      lore: 'A public artist',
      vocalIdentity: null,
      createdBy: 'alice',
      createdAt: now,
      parentVersionId: 'av1',
    });
    await setDoc(doc(db, 'artistVersions/otherAv'), {
      id: 'otherAv',
      artistId: 'privateArtist',
      versionNumber: 1,
      name: 'Nova',
      avatarURL: null,
      styleDNA: { genres: [], moods: [], tempoRange: { min: 1, max: 2 }, influences: [] },
      lore: 'A public artist',
      vocalIdentity: null,
      createdBy: 'alice',
      createdAt: now,
      parentVersionId: null,
    });
    await setDoc(doc(db, 'artistVersions/avSameName'), {
      id: 'avSameName',
      artistId: 'artist1',
      versionNumber: 3,
      name: 'Nova',
      avatarURL: 'https://cdn.example/look.jpg',
      styleDNA: { genres: [], moods: [], tempoRange: { min: 1, max: 2 }, influences: [] },
      lore: 'A public artist',
      vocalIdentity: null,
      createdBy: 'alice',
      createdAt: now,
      parentVersionId: 'av1',
    });
  });
  const ref = doc(dbFor('alice'), 'artists/artist1');
  await assertFails(updateDoc(ref, { currentVersionId: 'avSneaky', updatedAt: now }));
  await assertFails(updateDoc(ref, { currentVersionId: 'otherAv', updatedAt: now }));
  await assertSucceeds(updateDoc(ref, {
    currentVersionId: 'avSameName',
    avatarURL: 'https://cdn.example/look.jpg',
    updatedAt: now,
  }));
});

test('a legacy artist with a missing or mismatched nameLowercase can update its avatar', async () => {
  await seed(async (db) => {
    const missing = artistData({
      id: 'legacyMissing',
      currentVersionId: 'legacyAv',
      avatarURL: null,
    });
    delete missing.nameLowercase;
    await setDoc(doc(db, 'artists/legacyMissing'), missing);
    await setDoc(doc(db, 'artistVersions/legacyAv'), {
      id: 'legacyAv',
      artistId: 'legacyMissing',
      versionNumber: 1,
      name: 'Nova',
      avatarURL: null,
      createdBy: 'alice',
      createdAt: now,
      parentVersionId: null,
    });
    await setDoc(doc(db, 'artistVersions/legacyAv2'), {
      id: 'legacyAv2',
      artistId: 'legacyMissing',
      versionNumber: 2,
      name: 'Nova',
      avatarURL: 'https://cdn.example/look.jpg',
      createdBy: 'alice',
      createdAt: now,
      parentVersionId: 'legacyAv',
    });

    await setDoc(doc(db, 'artists/legacyMismatch'), artistData({
      id: 'legacyMismatch',
      name: 'Nova',
      nameLowercase: 'not-nova',
      currentVersionId: 'mismatchAv',
      avatarURL: null,
    }));
    await setDoc(doc(db, 'artistVersions/mismatchAv2'), {
      id: 'mismatchAv2',
      artistId: 'legacyMismatch',
      versionNumber: 2,
      name: 'Nova',
      avatarURL: 'https://cdn.example/other-look.jpg',
      createdBy: 'alice',
      createdAt: now,
      parentVersionId: null,
    });
  });

  const alice = dbFor('alice');
  await assertSucceeds(updateDoc(doc(alice, 'artists/legacyMissing'), {
    avatarURL: 'https://cdn.example/look.jpg',
    currentVersionId: 'legacyAv2',
    updatedAt: now,
  }));
  await assertSucceeds(updateDoc(doc(alice, 'artists/legacyMismatch'), {
    avatarURL: 'https://cdn.example/other-look.jpg',
    currentVersionId: 'mismatchAv2',
    updatedAt: now,
  }));
  const missing = await assertSucceeds(getDoc(doc(alice, 'artists/legacyMissing')));
  assert.equal(missing.data().name, 'Nova');
  assert.equal('nameLowercase' in missing.data(), false);
  const mismatched = await assertSucceeds(getDoc(doc(alice, 'artists/legacyMismatch')));
  assert.equal(mismatched.data().nameLowercase, 'not-nova');
});

test('collaboration records are readable by source song and created only as yourself', async () => {
  const alice = dbFor('alice');
  await assertSucceeds(setDoc(doc(alice, 'collaborations/col1'), {
    id: 'col1',
    type: 'fork',
    sourceSongId: 'song1',
    targetSongId: 'song2',
    collaboratorId: 'alice',
    notes: null,
    createdAt: now,
  }));
  await assertSucceeds(getDocs(query(
    collection(dbFor(null), 'collaborations'),
    where('sourceSongId', '==', 'song1'),
  )));
  await assertFails(getDocs(collection(dbFor(null), 'collaborations')));
  await assertFails(setDoc(doc(dbFor('bob'), 'collaborations/col2'), {
    id: 'col2',
    type: 'remix',
    sourceSongId: 'song1',
    targetSongId: 'song9',
    collaboratorId: 'alice',
    notes: null,
    createdAt: now,
  }));
});

test('launched-coin lookup by mint requires isPublic and hides private artists', async () => {
  await seed(async (db) => {
    await setDoc(doc(db, 'artists/artist1'), artistData({
      pumpFun: {
        mint: 'MintAddress111',
        url: 'https://pump.fun/coin',
        symbol: 'NOVA',
        launchedAt: now,
        creatorWallet: 'Wallet1111111111111111111111111111111111',
      },
    }));
    await setDoc(doc(db, 'artists/privateArtist'), artistData({
      id: 'privateArtist',
      isPublic: false,
      pumpFun: {
        mint: 'MintPrivate111',
        url: 'https://pump.fun/private',
        symbol: 'HIDE',
        launchedAt: now,
        creatorWallet: 'Wallet1111111111111111111111111111111111',
      },
    }));
  });
  await assertFails(getDocs(query(
    collection(dbFor(null), 'artists'),
    where('pumpFun.mint', 'in', ['MintAddress111', 'MintPrivate111']),
  )));
  const found = await assertSucceeds(getDocs(query(
    collection(dbFor(null), 'artists'),
    where('isPublic', '==', true),
    where('pumpFun.mint', 'in', ['MintAddress111', 'MintPrivate111']),
  )));
  assert.deepEqual(found.docs.map(snapshot => snapshot.id), ['artist1']);
});

test('signed-out Heat and Discover queries read public songs and artists only', async () => {
  await seedCatalog();
  const anon = dbFor(null);
  const heat = await assertSucceeds(getDocs(query(
    collection(anon, 'songs'),
    where('isPublic', '==', true),
    where('deletedAt', '==', null),
    orderBy('playCount', 'desc'),
  )));
  assert.deepEqual(heat.docs.map(snapshot => snapshot.id), ['song1']);

  const discover = await assertSucceeds(getDocs(query(
    collection(anon, 'songs'),
    where('isPublic', '==', true),
    orderBy('createdAt', 'desc'),
  )));
  assert.deepEqual(discover.docs.map(snapshot => snapshot.id), ['song1']);

  const artists = await assertSucceeds(getDocs(query(
    collection(anon, 'artists'),
    where('isPublic', '==', true),
    orderBy('createdAt', 'desc'),
  )));
  assert.deepEqual(artists.docs.map(snapshot => snapshot.id), ['artist1']);

  const artistSongs = await assertSucceeds(getDocs(query(
    collection(anon, 'songs'),
    where('artistId', '==', 'artist1'),
    where('isPublic', '==', true),
    orderBy('createdAt', 'desc'),
  )));
  assert.deepEqual(artistSongs.docs.map(snapshot => snapshot.id), ['song1']);
});

test('a private song is owner-only for get', async () => {
  await seedCatalog();
  await assertFails(getDoc(doc(dbFor(null), 'songs/privateSong')));
  await assertFails(getDoc(doc(dbFor('bob'), 'songs/privateSong')));
  await assertSucceeds(getDoc(doc(dbFor('alice'), 'songs/privateSong')));
  await assertFails(getDoc(doc(dbFor('bob'), 'artists/privateArtist')));
  await assertSucceeds(getDoc(doc(dbFor('alice'), 'artists/privateArtist')));
});

test('every client operation on coinMints is denied', async () => {
  await seed(async (db) => {
    await setDoc(doc(db, 'coinMints/mint1'), {
      uid: 'alice',
      creatorWallet: 'Wallet1111111111111111111111111111111111',
      createdAt: now,
    });
  });
  for (const uid of [null, 'alice', 'bob']) {
    const client = dbFor(uid);
    await assertFails(getDoc(doc(client, 'coinMints/mint1')));
    await assertFails(getDocs(collection(client, 'coinMints')));
    await assertFails(setDoc(doc(client, 'coinMints/mint2'), {
      uid: 'bob',
      creatorWallet: 'Wallet1111111111111111111111111111111111',
      createdAt: now,
    }));
    await assertFails(updateDoc(doc(client, 'coinMints/mint1'), { uid: 'bob' }));
    await assertFails(deleteDoc(doc(client, 'coinMints/mint1')));
    await assertFails(getDoc(doc(client, 'coinMints/mint1/nested/secret')));
    await assertFails(setDoc(doc(client, 'coinMints/mint1/nested/secret'), { uid: 'bob' }));
  }
});

test('every client operation on playRateLimits and coinMetadataUploads is denied', async () => {
  await seedCatalog();
  for (const uid of [null, 'alice', 'bob']) {
    const db = dbFor(uid);
    await assertFails(getDoc(doc(db, 'playRateLimits/limit1')));
    await assertFails(getDocs(collection(db, 'playRateLimits')));
    await assertFails(setDoc(doc(db, 'playRateLimits/limit2'), { count: 1 }));
    await assertFails(updateDoc(doc(db, 'playRateLimits/limit1'), { count: 2 }));
    await assertFails(deleteDoc(doc(db, 'playRateLimits/limit1')));
    await assertFails(getDoc(doc(db, 'playRateLimits/limit1/nested/secret')));
    await assertFails(setDoc(doc(db, 'playRateLimits/limit1/nested/secret'), { count: 1 }));

    await assertFails(getDoc(doc(db, 'coinMetadataUploads/alice')));
    await assertFails(getDocs(collection(db, 'coinMetadataUploads')));
    await assertFails(setDoc(doc(db, 'coinMetadataUploads/bob'), { uid: 'bob' }));
    await assertFails(updateDoc(doc(db, 'coinMetadataUploads/alice'), { uid: 'bob' }));
    await assertFails(deleteDoc(doc(db, 'coinMetadataUploads/alice')));
    await assertFails(getDoc(doc(db, 'coinMetadataUploads/alice/coinUploads/upload1')));
    await assertFails(getDocs(collection(db, 'coinMetadataUploads/alice/coinUploads')));
    await assertFails(setDoc(doc(db, 'coinMetadataUploads/alice/coinUploads/upload2'), { expireAt: now }));
    await assertFails(updateDoc(doc(db, 'coinMetadataUploads/alice/coinUploads/upload1'), { expireAt: now }));
    await assertFails(deleteDoc(doc(db, 'coinMetadataUploads/alice/coinUploads/upload1')));
  }
});

test('TF 15 create payloads pass and the abusive variants are denied', async () => {
  await seedCatalog();
  const alice = dbFor('alice');
  const anon = dbFor(null);

  await assertSucceeds(setDoc(doc(alice, 'songs/tfSong'), songData({
    id: 'tfSong',
    currentVersionId: 'tfSongVer',
    playCount: 0,
    albumCoverPath: null,
    albumCoverThumbnail: null,
    coverPosterUrl: null,
    coverVideoUrl: null,
    coverMotionStatus: null,
    coverMotionError: null,
    coverUpdatedAt: null,
    coverProvider: null,
  })));
  await assertFails(setDoc(doc(alice, 'songs/loud'), songData({
    id: 'loud',
    playCount: 5,
  })));
  await assertFails(setDoc(doc(alice, 'songs/covered'), songData({
    id: 'covered',
    coverPosterUrl: 'https://cdn.example/cover.jpg',
  })));

  await assertSucceeds(setDoc(doc(alice, 'songVersions/tfVer'), versionData({
    id: 'tfVer',
    songId: 'song1',
    versionNumber: 2,
    createdBy: 'alice',
    audioURL: null,
    providerOutputId: null,
  })));
  const versionOmitted = versionData({
    id: 'tfVerOmit',
    songId: 'song1',
    versionNumber: 3,
    createdBy: 'alice',
  });
  delete versionOmitted.audioURL;
  delete versionOmitted.providerOutputId;
  await assertSucceeds(setDoc(doc(alice, 'songVersions/tfVerOmit'), versionOmitted));
  await assertFails(setDoc(doc(alice, 'songVersions/tfVerAudio'), versionData({
    id: 'tfVerAudio',
    songId: 'song1',
    versionNumber: 4,
    audioURL: 'https://cdn.example/audio.mp3',
  })));

  await assertSucceeds(setDoc(doc(alice, 'artists/tfArtist'), artistData({
    id: 'tfArtist',
    ownerId: 'alice',
    pumpFun: {
      mint: 'MintFromPhone111',
      url: 'https://pump.fun/coin/MintFromPhone111',
      symbol: 'TF',
      launchedAt: now,
      creatorWallet: 'Wallet1111111111111111111111111111111111',
    },
    x: {
      status: 'disconnected',
      username: null,
      userId: null,
      connectedAt: null,
      pausedAt: null,
      lastError: null,
      lastErrorAt: null,
      profileSyncedAt: null,
      recentPostTexts: [],
      posts: [],
    },
  })));
  const xOmitted = artistData({
    id: 'tfArtistX',
    name: 'Nova X',
    nameLowercase: 'nova x',
    x: {
      status: 'disconnected',
      username: null,
      userId: null,
      connectedAt: null,
      pausedAt: null,
      lastError: null,
      lastErrorAt: null,
      profileSyncedAt: null,
    },
  });
  await assertSucceeds(setDoc(doc(alice, 'artists/tfArtistX'), xOmitted));
  await assertFails(setDoc(doc(alice, 'artists/tfMeta'), artistData({
    id: 'tfMeta',
    coinMetadataId: 'meta-id',
  })));
  await assertFails(updateDoc(doc(alice, 'artists/artist1'), {
    pumpFun: {
      mint: 'MintAddress111',
      url: 'https://pump.fun/coin',
      symbol: 'NOVA',
      launchedAt: now,
      creatorWallet: 'Wallet1111111111111111111111111111111111',
    },
  }));
  await assertFails(updateDoc(doc(alice, 'artists/artist1'), {
    x: {
      status: 'connected',
      username: 'nova',
      userId: '999',
      connectedAt: now,
      pausedAt: null,
      lastError: null,
      lastErrorAt: null,
      profileSyncedAt: null,
      recentPostTexts: [],
      posts: [],
    },
  }));

  await assertSucceeds(setDoc(doc(alice, 'artistVersions/tfAv'), {
    id: 'tfAv',
    artistId: 'artist1',
    versionNumber: 2,
    name: 'Nova',
    avatarURL: null,
    styleDNA: { genres: ['pop'], moods: ['bright'], tempoRange: { min: 90, max: 120 }, influences: [] },
    lore: 'A public artist',
    vocalIdentity: null,
    createdBy: 'alice',
    createdAt: now,
    parentVersionId: null,
  }));

  await assertSucceeds(setDoc(doc(alice, 'generations/tfGen'), {
    id: 'tfGen',
    songId: 'song1',
    artistVersionId: 'av1',
    songVersionId: null,
    prompt: { structured: {}, freeText: 'tf' },
    parameters: {},
    provider: 'musicgpt',
    status: 'pending',
    providerTaskId: null,
    providerConversionIds: null,
    providerProcessedConversions: [],
    output: { audioURL: null, stems: [], metadata: {} },
    error: null,
    createdAt: now,
    completedAt: null,
    contentHash: null,
  }));
  const generationOmitted = {
    id: 'tfGenOmit',
    songId: 'song1',
    artistVersionId: 'av1',
    songVersionId: null,
    prompt: { structured: {}, freeText: 'tf' },
    parameters: {},
    provider: 'musicgpt',
    status: 'pending',
    providerTaskId: null,
    providerConversionIds: null,
    providerProcessedConversions: [],
    output: { metadata: {} },
    error: null,
    createdAt: now,
  };
  await assertSucceeds(setDoc(doc(alice, 'generations/tfGenOmit'), generationOmitted));
  await assertFails(setDoc(doc(alice, 'generations/tfGenDone'), {
    ...generationOmitted,
    id: 'tfGenDone',
    completedAt: now,
    output: { audioURL: 'https://cdn.example/out.mp3', stems: ['https://cdn.example/stem.mp3'], metadata: {} },
  }));
  await assertFails(setDoc(doc(dbFor('bob'), 'generations/stolen'), {
    id: 'stolen',
    songId: 'song1',
    status: 'pending',
    completedAt: null,
    contentHash: null,
    output: { audioURL: null, stems: null, metadata: {} },
  }));

  const publicSongs = await assertSucceeds(getDocs(query(
    collection(anon, 'songs'),
    where('isPublic', '==', true),
    where('deletedAt', '==', null),
    orderBy('createdAt', 'desc'),
  )));
  assert.ok(publicSongs.docs.every(snapshot => snapshot.data().isPublic === true));

  const topSongs = await assertSucceeds(getDocs(query(
    collection(anon, 'songs'),
    where('isPublic', '==', true),
    where('deletedAt', '==', null),
    orderBy('playCount', 'desc'),
  )));
  assert.ok(topSongs.docs.some(snapshot => snapshot.id === 'song1'));

  const artistSongs = await assertSucceeds(getDocs(query(
    collection(anon, 'songs'),
    where('artistId', '==', 'artist1'),
    where('isPublic', '==', true),
    orderBy('createdAt', 'desc'),
  )));
  assert.ok(artistSongs.docs.every(snapshot => snapshot.id !== 'privateSong'));

  const publicArtists = await assertSucceeds(getDocs(query(
    collection(anon, 'artists'),
    where('isPublic', '==', true),
    orderBy('createdAt', 'desc'),
  )));
  assert.ok(publicArtists.docs.every(snapshot => snapshot.data().isPublic === true));
  assert.equal(publicArtists.docs.some(snapshot => snapshot.id === 'privateArtist'), false);

  const owned = await assertSucceeds(getDocs(query(
    collection(alice, 'artists'),
    where('ownerId', '==', 'alice'),
    orderBy('createdAt', 'desc'),
  )));
  const ownedIds = owned.docs.map(snapshot => snapshot.id);
  assert.ok(ownedIds.includes('artist1'));
  assert.ok(ownedIds.includes('privateArtist'));
  await assertFails(getDocs(query(
    collection(anon, 'artists'),
    where('ownerId', '==', 'alice'),
    orderBy('createdAt', 'desc'),
  )));

  const versions = await assertSucceeds(getDocs(query(
    collection(anon, 'songVersions'),
    where('songId', '==', 'song1'),
    orderBy('versionNumber', 'asc'),
  )));
  assert.deepEqual(versions.docs.map(snapshot => snapshot.id), ['ver1', 'tfVer', 'tfVerOmit']);

  const generations = await assertSucceeds(getDocs(query(
    collection(anon, 'generations'),
    where('songId', '==', 'song1'),
    orderBy('createdAt', 'desc'),
  )));
  assert.ok(generations.docs.some(snapshot => snapshot.id === 'gen1'));
  await assertFails(getDocs(query(
    collection(anon, 'generations'),
    where('songId', '==', 'privateSong'),
    orderBy('createdAt', 'desc'),
  )));

  await assertSucceeds(getDoc(doc(anon, 'config/mobile')));
});

test('web client create payloads pass, and a missing or foreign owner is denied', async () => {
  await seedCatalog();
  await seed(async (db) => {
    await setDoc(doc(db, 'songs/bobSong'), songData({
      id: 'bobSong',
      ownerId: 'bob',
    }));
  });
  const alice = dbFor('alice');
  const styleDNA = {
    genres: ['jazz'],
    moods: ['calm'],
    tempoRange: { min: 80, max: 120 },
    influences: [],
  };

  // createArtist: empty coin (launch opted out) plus emptyXConnection().
  await assertSucceeds(setDoc(doc(alice, 'artists/webArtist'), {
    id: 'webArtist',
    ownerId: 'alice',
    name: 'Nova Web',
    nameLowercase: 'nova web',
    avatarURL: null,
    styleDNA,
    lore: 'A short bio',
    vocalIdentity: null,
    isPublic: true,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    currentVersionId: 'webAv',
    pumpFun: {
      mint: null,
      url: null,
      symbol: null,
      launchedAt: null,
      creatorWallet: null,
    },
    x: {
      status: 'disconnected',
      username: null,
      userId: null,
      connectedAt: null,
      pausedAt: null,
      lastError: null,
      lastErrorAt: null,
      profileSyncedAt: null,
      recentPostTexts: [],
      posts: [],
    },
  }));
  // createArtist when the wallet launch returns a coin. Same keys, real values.
  await assertSucceeds(setDoc(doc(alice, 'artists/webLaunched'), {
    id: 'webLaunched',
    ownerId: 'alice',
    name: 'Nova Coin',
    nameLowercase: 'nova coin',
    avatarURL: 'https://cdn.example/look.jpg',
    styleDNA,
    lore: 'Launched',
    vocalIdentity: 'warm alto',
    isPublic: true,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    currentVersionId: 'webAvLaunch',
    pumpFun: {
      mint: 'MintFromWeb111',
      url: 'https://pump.fun/coin/MintFromWeb111',
      symbol: 'WEB',
      launchedAt: now,
      creatorWallet: 'Wallet1111111111111111111111111111111111',
    },
    x: {
      status: 'disconnected',
      username: null,
      userId: null,
      connectedAt: null,
      pausedAt: null,
      lastError: null,
      lastErrorAt: null,
      profileSyncedAt: null,
      recentPostTexts: [],
      posts: [],
    },
  }));

  // Initial artist version from createArtist, then a later createArtistVersion.
  await assertSucceeds(setDoc(doc(alice, 'artistVersions/webAv'), {
    id: 'webAv',
    artistId: 'webArtist',
    versionNumber: 1,
    name: 'Nova Web',
    avatarURL: null,
    styleDNA,
    lore: 'A short bio',
    vocalIdentity: null,
    createdBy: 'alice',
    createdAt: now,
    parentVersionId: null,
  }));
  await assertSucceeds(setDoc(doc(alice, 'artistVersions/webAv2'), {
    id: 'webAv2',
    artistId: 'webArtist',
    versionNumber: 2,
    name: 'Nova Web',
    avatarURL: 'https://cdn.example/look.jpg',
    styleDNA,
    lore: 'Updated bio',
    vocalIdentity: 'warm alto',
    createdBy: 'alice',
    createdAt: now,
    parentVersionId: 'webAv',
  }));

  // createSong, then its first song version, then createSongVersion.
  await assertSucceeds(setDoc(doc(alice, 'songs/webSong'), {
    id: 'webSong',
    ownerId: 'alice',
    artistId: 'webArtist',
    artistVersionId: 'webAv',
    title: 'First Light',
    isPublic: true,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    currentVersionId: 'webVer',
    parentSongId: null,
    collaborationType: null,
    albumCoverPath: null,
    albumCoverThumbnail: null,
    coverPosterUrl: null,
    coverVideoUrl: null,
    coverMotionStatus: null,
    coverMotionError: null,
    coverUpdatedAt: null,
    coverProvider: null,
    playCount: 0,
  }));
  await assertSucceeds(setDoc(doc(alice, 'songVersions/webVer'), {
    id: 'webVer',
    songId: 'webSong',
    versionNumber: 1,
    title: 'First Light',
    createdBy: 'alice',
    createdAt: now,
    parentVersionId: null,
    audioURL: null,
    providerOutputId: null,
    isPrimary: true,
  }));
  await assertSucceeds(setDoc(doc(alice, 'songVersions/webVer2'), {
    id: 'webVer2',
    songId: 'webSong',
    versionNumber: 2,
    title: 'First Light',
    createdBy: 'alice',
    createdAt: now,
    parentVersionId: 'webVer',
    audioURL: null,
    providerOutputId: null,
    isPrimary: false,
  }));

  // createGeneration after MusicGPT returns a task, with ownerId.
  await assertSucceeds(setDoc(doc(alice, 'generations/webGen'), {
    id: 'webGen',
    ownerId: 'alice',
    songId: 'webSong',
    artistVersionId: 'webAv',
    songVersionId: null,
    prompt: { structured: {}, freeText: 'a chorus' },
    parameters: { quality: 'medium' },
    provider: 'musicgpt',
    status: 'pending',
    providerTaskId: 'task-web',
    providerConversionIds: ['conv-1'],
    providerProcessedConversions: [],
    output: {
      audioURL: null,
      stems: null,
      metadata: { conversionIds: ['conv-1'] },
    },
    error: null,
    createdAt: now,
    completedAt: null,
    contentHash: null,
  }));
  // Stub provider path from the same function.
  await assertSucceeds(setDoc(doc(alice, 'generations/webStub'), {
    id: 'webStub',
    ownerId: 'alice',
    songId: 'webSong',
    artistVersionId: 'webAv',
    songVersionId: null,
    prompt: { structured: {}, freeText: 'a chorus' },
    parameters: { quality: 'medium' },
    provider: 'stub',
    status: 'pending',
    providerTaskId: null,
    providerConversionIds: null,
    providerProcessedConversions: [],
    output: { audioURL: null, stems: null, metadata: {} },
    error: null,
    createdAt: now,
    completedAt: null,
    contentHash: null,
  }));

  const songMissing = songData({ id: 'songMissing' });
  delete songMissing.ownerId;
  await assertFails(setDoc(doc(alice, 'songs/songMissing'), songMissing));
  await assertFails(setDoc(doc(alice, 'songs/songForeign'), songData({
    id: 'songForeign',
    ownerId: 'bob',
  })));

  const artistMissing = artistData({ id: 'artistMissing', name: 'Missing', nameLowercase: 'missing' });
  delete artistMissing.ownerId;
  await assertFails(setDoc(doc(alice, 'artists/artistMissing'), artistMissing));
  await assertFails(setDoc(doc(alice, 'artists/artistForeign'), artistData({
    id: 'artistForeign',
    name: 'Foreign',
    nameLowercase: 'foreign',
    ownerId: 'bob',
  })));

  const versionMissing = versionData({ id: 'verMissing', songId: 'song1' });
  delete versionMissing.createdBy;
  await assertFails(setDoc(doc(alice, 'songVersions/verMissing'), versionMissing));
  await assertFails(setDoc(doc(alice, 'songVersions/verForeign'), versionData({
    id: 'verForeign',
    songId: 'song1',
    createdBy: 'bob',
  })));

  const artistVersionMissing = {
    id: 'avMissing',
    artistId: 'artist1',
    versionNumber: 2,
    name: 'Nova',
    avatarURL: null,
    styleDNA,
    lore: 'A public artist',
    vocalIdentity: null,
    createdAt: now,
    parentVersionId: null,
  };
  await assertFails(setDoc(doc(alice, 'artistVersions/avMissing'), artistVersionMissing));
  await assertFails(setDoc(doc(alice, 'artistVersions/avForeign'), {
    ...artistVersionMissing,
    id: 'avForeign',
    createdBy: 'bob',
  }));

  // TF 15 omits ownerId and is allowed only because Alice owns the song.
  await assertSucceeds(setDoc(doc(alice, 'generations/tfShape'), {
    id: 'tfShape',
    songId: 'song1',
    artistVersionId: 'av1',
    songVersionId: null,
    prompt: { structured: {}, freeText: 'tf' },
    parameters: {},
    provider: 'musicgpt',
    status: 'pending',
    providerTaskId: null,
    providerConversionIds: null,
    providerProcessedConversions: [],
    output: { audioURL: null, stems: null, metadata: {} },
    error: null,
    createdAt: now,
    completedAt: null,
    contentHash: null,
  }));
  await assertFails(setDoc(doc(dbFor('bob'), 'generations/tfOther'), {
    id: 'tfOther',
    songId: 'song1',
    status: 'pending',
    completedAt: null,
    contentHash: null,
    output: { audioURL: null, stems: null, metadata: {} },
  }));
  await assertFails(setDoc(doc(alice, 'generations/genForeign'), {
    id: 'genForeign',
    ownerId: 'bob',
    songId: 'song1',
    status: 'pending',
    completedAt: null,
    contentHash: null,
    output: { audioURL: null, stems: null, metadata: {} },
  }));
  await assertFails(setDoc(doc(alice, 'generations/genOtherSong'), {
    id: 'genOtherSong',
    ownerId: 'alice',
    songId: 'bobSong',
    status: 'pending',
    completedAt: null,
    contentHash: null,
    output: { audioURL: null, stems: null, metadata: {} },
  }));
});

test('client list queries are allowed only for the principal the rules expect', async () => {
  await seedCatalog();
  await seed(async (db) => {
    await setDoc(doc(db, 'conversations/c1'), {
      id: 'c1',
      type: 'direct',
      participants: ['alice', 'bob'],
      artistId: 'artist1',
      createdBy: 'alice',
      createdAt: now,
      updatedAt: now,
      lastMessageAt: null,
      lastMessagePreview: null,
    });
    await setDoc(doc(db, 'messages/m1'), {
      id: 'm1',
      conversationId: 'c1',
      senderId: 'alice',
      content: 'hey',
      createdAt: now,
      readBy: ['alice'],
      deletedAt: null,
    });
    await setDoc(doc(db, 'comments/c1'), {
      id: 'c1',
      targetType: 'song',
      targetId: 'song1',
      authorId: 'alice',
      content: 'hello',
      parentCommentId: null,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    });
    await setDoc(doc(db, 'comments/reply1'), {
      id: 'reply1',
      targetType: 'song',
      targetId: 'song1',
      authorId: 'bob',
      content: 'reply',
      parentCommentId: 'c1',
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    });
    await setDoc(doc(db, 'follows/f1'), {
      id: 'f1',
      followerId: 'bob',
      artistId: 'artist1',
      createdAt: now,
    });
    await setDoc(doc(db, 'notifications/n1'), {
      id: 'n1',
      userId: 'alice',
      type: 'song_ready',
      songId: 'song1',
      generationId: 'gen1',
      read: false,
      createdAt: now,
      deletedAt: null,
    });
    await setDoc(doc(db, 'collaborations/col1'), {
      id: 'col1',
      type: 'fork',
      sourceSongId: 'song1',
      targetSongId: 'song2',
      collaboratorId: 'alice',
      notes: null,
      createdAt: now,
    });
  });

  const anon = dbFor(null);
  const alice = dbFor('alice');
  const bob = dbFor('bob');
  const carol = dbFor('carol');

  // findDirectConversation and findDirectConversationByArtist fallbacks.
  const participantFallback = await assertSucceeds(getDocs(query(
    collection(alice, 'conversations'),
    where('participants', 'array-contains', 'alice'),
  )));
  assert.deepEqual(participantFallback.docs.map(snapshot => snapshot.id), ['c1']);
  await assertFails(getDocs(query(
    collection(carol, 'conversations'),
    where('participants', 'array-contains', 'alice'),
  )));

  // findDirectConversation primary.
  const direct = await assertSucceeds(getDocs(query(
    collection(alice, 'conversations'),
    where('type', '==', 'direct'),
    where('participants', 'array-contains', 'alice'),
  )));
  assert.deepEqual(direct.docs.map(snapshot => snapshot.id), ['c1']);
  await assertFails(getDocs(query(
    collection(carol, 'conversations'),
    where('type', '==', 'direct'),
    where('participants', 'array-contains', 'alice'),
  )));

  // findDirectConversationByArtist primary.
  const byArtist = await assertSucceeds(getDocs(query(
    collection(alice, 'conversations'),
    where('type', '==', 'direct'),
    where('artistId', '==', 'artist1'),
    where('participants', 'array-contains', 'alice'),
  )));
  assert.deepEqual(byArtist.docs.map(snapshot => snapshot.id), ['c1']);
  await assertFails(getDocs(query(
    collection(carol, 'conversations'),
    where('type', '==', 'direct'),
    where('artistId', '==', 'artist1'),
    where('participants', 'array-contains', 'alice'),
  )));

  // getUserConversations and ChatList.
  const inbox = await assertSucceeds(getDocs(query(
    collection(alice, 'conversations'),
    where('participants', 'array-contains', 'alice'),
    orderBy('updatedAt', 'desc'),
    limit(50),
  )));
  assert.deepEqual(inbox.docs.map(snapshot => snapshot.id), ['c1']);
  const chatList = await assertSucceeds(getDocs(query(
    collection(alice, 'conversations'),
    where('participants', 'array-contains', 'alice'),
    orderBy('updatedAt', 'desc'),
  )));
  assert.deepEqual(chatList.docs.map(snapshot => snapshot.id), ['c1']);
  await assertFails(getDocs(query(
    collection(carol, 'conversations'),
    where('participants', 'array-contains', 'alice'),
    orderBy('updatedAt', 'desc'),
  )));

  // getMessages and ChatView, including the no-orderBy fallback.
  const messages = await assertSucceeds(getDocs(query(
    collection(bob, 'messages'),
    where('conversationId', '==', 'c1'),
    where('deletedAt', '==', null),
    orderBy('createdAt', 'desc'),
    limit(51),
  )));
  assert.deepEqual(messages.docs.map(snapshot => snapshot.id), ['m1']);
  const chatView = await assertSucceeds(getDocs(query(
    collection(alice, 'messages'),
    where('conversationId', '==', 'c1'),
    where('deletedAt', '==', null),
    orderBy('createdAt', 'desc'),
    limit(50),
  )));
  assert.deepEqual(chatView.docs.map(snapshot => snapshot.id), ['m1']);
  const messageFallback = await assertSucceeds(getDocs(query(
    collection(alice, 'messages'),
    where('conversationId', '==', 'c1'),
    where('deletedAt', '==', null),
    limit(50),
  )));
  assert.deepEqual(messageFallback.docs.map(snapshot => snapshot.id), ['m1']);
  await assertFails(getDocs(query(
    collection(carol, 'messages'),
    where('conversationId', '==', 'c1'),
    where('deletedAt', '==', null),
    orderBy('createdAt', 'desc'),
    limit(50),
  )));
  await assertFails(getDocs(query(
    collection(carol, 'messages'),
    where('conversationId', '==', 'c1'),
    where('deletedAt', '==', null),
  )));

  // getComments, getReplies, getCommentCount.
  const comments = await assertSucceeds(getDocs(query(
    collection(anon, 'comments'),
    where('targetType', '==', 'song'),
    where('targetId', '==', 'song1'),
    where('parentCommentId', '==', null),
    where('deletedAt', '==', null),
    orderBy('createdAt', 'desc'),
    limit(51),
  )));
  assert.deepEqual(comments.docs.map(snapshot => snapshot.id), ['c1']);
  const commentsFallback = await assertSucceeds(getDocs(query(
    collection(anon, 'comments'),
    where('targetType', '==', 'song'),
    where('targetId', '==', 'song1'),
    where('parentCommentId', '==', null),
    where('deletedAt', '==', null),
  )));
  assert.deepEqual(commentsFallback.docs.map(snapshot => snapshot.id), ['c1']);
  const replies = await assertSucceeds(getDocs(query(
    collection(anon, 'comments'),
    where('parentCommentId', '==', 'c1'),
    where('deletedAt', '==', null),
    orderBy('createdAt', 'asc'),
    limit(51),
  )));
  assert.deepEqual(replies.docs.map(snapshot => snapshot.id), ['reply1']);
  const repliesFallback = await assertSucceeds(getDocs(query(
    collection(anon, 'comments'),
    where('parentCommentId', '==', 'c1'),
    where('deletedAt', '==', null),
  )));
  assert.deepEqual(repliesFallback.docs.map(snapshot => snapshot.id), ['reply1']);
  const commentCount = await assertSucceeds(getDocs(query(
    collection(anon, 'comments'),
    where('targetType', '==', 'song'),
    where('targetId', '==', 'song1'),
    where('deletedAt', '==', null),
  )));
  assert.equal(commentCount.size, 2);

  // unfollow / isFollowing, getFollowing, getFollowers.
  const pair = await assertSucceeds(getDocs(query(
    collection(anon, 'follows'),
    where('followerId', '==', 'bob'),
    where('artistId', '==', 'artist1'),
  )));
  assert.deepEqual(pair.docs.map(snapshot => snapshot.id), ['f1']);
  const following = await assertSucceeds(getDocs(query(
    collection(anon, 'follows'),
    where('followerId', '==', 'bob'),
    orderBy('createdAt', 'desc'),
    limit(100),
  )));
  assert.deepEqual(following.docs.map(snapshot => snapshot.id), ['f1']);
  const followingFallback = await assertSucceeds(getDocs(query(
    collection(anon, 'follows'),
    where('followerId', '==', 'bob'),
  )));
  assert.deepEqual(followingFallback.docs.map(snapshot => snapshot.id), ['f1']);
  const followers = await assertSucceeds(getDocs(query(
    collection(anon, 'follows'),
    where('artistId', '==', 'artist1'),
    orderBy('createdAt', 'desc'),
    limit(100),
  )));
  assert.deepEqual(followers.docs.map(snapshot => snapshot.id), ['f1']);

  // UserMenu and getUnreadNotifications. A songId list is denied, including
  // for the song owner, because it is not limited to the recipient.
  const unread = await assertSucceeds(getDocs(query(
    collection(alice, 'notifications'),
    where('userId', '==', 'alice'),
    where('read', '==', false),
    orderBy('createdAt', 'desc'),
  )));
  assert.deepEqual(unread.docs.map(snapshot => snapshot.id), ['n1']);
  const unreadFallback = await assertSucceeds(getDocs(query(
    collection(alice, 'notifications'),
    where('userId', '==', 'alice'),
    where('read', '==', false),
  )));
  assert.deepEqual(unreadFallback.docs.map(snapshot => snapshot.id), ['n1']);
  await assertFails(getDocs(query(
    collection(bob, 'notifications'),
    where('userId', '==', 'alice'),
    where('read', '==', false),
  )));
  await assertFails(getDocs(query(
    collection(alice, 'notifications'),
    where('songId', '==', 'song1'),
    orderBy('createdAt', 'desc'),
  )));
  await assertFails(getDocs(query(
    collection(carol, 'notifications'),
    where('songId', '==', 'song1'),
    orderBy('createdAt', 'desc'),
  )));
  const idempotent = await assertSucceeds(getDocs(query(
    collection(alice, 'notifications'),
    where('userId', '==', 'alice'),
    where('songId', '==', 'song1'),
    where('generationId', '==', 'gen1'),
  )));
  assert.deepEqual(idempotent.docs.map(snapshot => snapshot.id), ['n1']);
  await assertFails(getDocs(query(
    collection(alice, 'notifications'),
    where('userId', '==', 'bob'),
    where('songId', '==', 'song1'),
    where('generationId', '==', 'gen1'),
  )));
  await assertFails(getDocs(query(
    collection(bob, 'notifications'),
    where('userId', '==', 'alice'),
    where('songId', '==', 'song1'),
    where('generationId', '==', 'gen1'),
  )));

  // getUserSongs.
  const ownedSongs = await assertSucceeds(getDocs(query(
    collection(alice, 'songs'),
    where('ownerId', '==', 'alice'),
    orderBy('createdAt', 'desc'),
    limit(100),
  )));
  assert.ok(ownedSongs.docs.some(snapshot => snapshot.id === 'song1'));
  assert.ok(ownedSongs.docs.some(snapshot => snapshot.id === 'privateSong'));
  await assertFails(getDocs(query(
    collection(bob, 'songs'),
    where('ownerId', '==', 'alice'),
    orderBy('createdAt', 'desc'),
    limit(100),
  )));

  // getArtistVersions.
  const artistVersions = await assertSucceeds(getDocs(query(
    collection(anon, 'artistVersions'),
    where('artistId', '==', 'artist1'),
    orderBy('versionNumber', 'asc'),
  )));
  assert.deepEqual(artistVersions.docs.map(snapshot => snapshot.id), ['av1']);
  await assertFails(getDocs(query(
    collection(anon, 'artistVersions'),
    where('artistId', '==', 'privateArtist'),
    orderBy('versionNumber', 'asc'),
  )));

  // checkArtistNameAvailable primary. privateArtist shares the name and is excluded.
  const names = await assertSucceeds(getDocs(query(
    collection(anon, 'artists'),
    where('isPublic', '==', true),
    where('deletedAt', '==', null),
    where('nameLowercase', '==', 'nova'),
    limit(10),
  )));
  assert.deepEqual(names.docs.map(snapshot => snapshot.id), ['artist1']);

  // getSongsFromArtists and FeedPageClient.
  const feed = await assertSucceeds(getDocs(query(
    collection(anon, 'songs'),
    where('artistId', 'in', ['artist1']),
    where('isPublic', '==', true),
    where('deletedAt', '==', null),
    orderBy('createdAt', 'desc'),
    limit(10),
  )));
  assert.deepEqual(feed.docs.map(snapshot => snapshot.id), ['song1']);

  // getSongCollaborations.
  const collabs = await assertSucceeds(getDocs(query(
    collection(anon, 'collaborations'),
    where('sourceSongId', '==', 'song1'),
    orderBy('createdAt', 'desc'),
  )));
  assert.deepEqual(collabs.docs.map(snapshot => snapshot.id), ['col1']);

  // getSongVersionGenerations used to list on songVersionId. That shape is denied.
  // The client now lists by songId, which is the getSongGenerations shape.
  await assertFails(getDocs(query(
    collection(alice, 'generations'),
    where('songVersionId', '==', 'ver1'),
    orderBy('createdAt', 'desc'),
  )));
  await assertFails(getDocs(query(
    collection(anon, 'generations'),
    where('songVersionId', '==', 'ver1'),
    orderBy('createdAt', 'desc'),
  )));
});

function reportData(overrides = {}) {
  return {
    reporterUid: 'alice',
    targetType: 'song',
    targetId: 'song1',
    reason: 'spam_scam',
    status: 'open',
    createdAt: now,
    ...overrides,
  };
}

function dmReport(overrides = {}) {
  return {
    reporterUid: 'alice',
    targetType: 'dm_message',
    targetId: 'm1',
    messageId: 'm1',
    threadId: 'c1',
    targetOwnerId: 'bob',
    reason: 'spam_scam',
    status: 'open',
    createdAt: serverTimestamp(),
    ...overrides,
  };
}

test('the owner can store terms acceptance and other fields stay locked', async () => {
  await seedCatalog();
  const alice = dbFor('alice');
  await assertSucceeds(updateDoc(doc(alice, 'users/alice'), {
    termsAcceptedAt: serverTimestamp(),
    termsVersion: '2026-10-26',
  }));
  await assertSucceeds(updateDoc(doc(alice, 'users/alice'), {
    termsVersion: '',
  }));
  await assertSucceeds(updateDoc(doc(alice, 'users/alice'), {
    termsVersion: 'x'.repeat(65),
  }));
  await assertSucceeds(updateDoc(doc(alice, 'users/alice'), {
    displayName: 'Alice Two',
    updatedAt: now,
  }));
  await assertFails(updateDoc(doc(alice, 'users/alice'), { termsVersion: 1 }));
  await assertFails(updateDoc(doc(alice, 'users/alice'), { termsAcceptedAt: now }));
  await assertFails(updateDoc(doc(alice, 'users/alice'), { termsAcceptedAt: '2026-10-26' }));
  await assertFails(updateDoc(doc(alice, 'users/alice'), { email: 'alice@example.com' }));
  await assertFails(updateDoc(doc(dbFor('bob'), 'users/alice'), {
    termsAcceptedAt: serverTimestamp(),
    termsVersion: '2026-10-26',
  }));
  await assertSucceeds(setDoc(doc(dbFor('carol'), 'users/carol'), {
    termsAcceptedAt: serverTimestamp(),
    termsVersion: '2026-10-26',
  }));
  await assertFails(setDoc(doc(dbFor('dave'), 'users/dave'), {
    termsAcceptedAt: now,
    termsVersion: '2026-10-26',
  }));
  await assertFails(setDoc(doc(dbFor('erin'), 'users/erin'), {
    termsVersion: '2026-10-26',
  }));
  await assertSucceeds(setDoc(doc(dbFor('bob'), 'users/bob'), {
    displayName: 'Bob',
    photoURL: null,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    termsAcceptedAt: serverTimestamp(),
    termsVersion: '2026-10-26',
  }));
  await assertFails(setDoc(doc(dbFor('frank'), 'users/frank'), {
    displayName: 'Frank',
    photoURL: null,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    termsAcceptedAt: now,
    termsVersion: '2026-10-26',
  }));
  await assertFails(setDoc(doc(dbFor('gina'), 'users/gina'), {
    displayName: 'Gina',
    photoURL: null,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    termsVersion: 2,
  }));
});

test('blocks/{uid} is an owner-only list of at most 500 entries', async () => {
  const alice = dbFor('alice');
  const bob = dbFor('bob');
  const anon = dbFor(null);
  await assertSucceeds(setDoc(doc(alice, 'blocks/alice'), {
    blockedUids: ['bob', 'carol'],
    updatedAt: serverTimestamp(),
  }));
  const own = await assertSucceeds(getDoc(doc(alice, 'blocks/alice')));
  assert.deepEqual(own.data().blockedUids, ['bob', 'carol']);
  await assertSucceeds(updateDoc(doc(alice, 'blocks/alice'), {
    blockedUids: [],
    updatedAt: serverTimestamp(),
  }));
  const blockedCap = 500;
  await assertSucceeds(setDoc(doc(alice, 'blocks/alice'), {
    blockedUids: Array.from({ length: blockedCap }, (_, index) => `uid-${index}`),
    updatedAt: serverTimestamp(),
  }));
  await assertFails(setDoc(doc(alice, 'blocks/alice'), {
    blockedUids: Array.from({ length: blockedCap + 1 }, (_, index) => `uid-${index}`),
    updatedAt: serverTimestamp(),
  }));
  await assertSucceeds(setDoc(doc(alice, 'blocks/alice'), {
    blockedUids: ['bob', 1],
    updatedAt: serverTimestamp(),
  }));
  await assertFails(setDoc(doc(alice, 'blocks/alice'), {
    blockedUids: ['bob'],
    updatedAt: now,
  }));
  await assertFails(setDoc(doc(alice, 'blocks/alice'), {
    blockedUids: ['bob'],
  }));
  await assertFails(setDoc(doc(alice, 'blocks/alice'), {
    blockedUids: ['bob'],
    updatedAt: serverTimestamp(),
    note: 'nope',
  }));
  await assertFails(setDoc(doc(alice, 'blocks/alice'), {
    blockedUids: 'bob',
    updatedAt: serverTimestamp(),
  }));
  await assertFails(getDoc(doc(bob, 'blocks/alice')));
  await assertFails(getDoc(doc(anon, 'blocks/alice')));
  await assertFails(setDoc(doc(bob, 'blocks/alice'), {
    blockedUids: ['alice'],
    updatedAt: serverTimestamp(),
  }));
  await assertFails(updateDoc(doc(bob, 'blocks/alice'), { blockedUids: [] }));
  await assertFails(deleteDoc(doc(bob, 'blocks/alice')));
  await assertFails(getDocs(collection(alice, 'blocks')));
  await assertSucceeds(deleteDoc(doc(alice, 'blocks/alice')));
  await assertSucceeds(setDoc(doc(bob, 'blocks/bob'), {
    blockedUids: ['alice'],
    updatedAt: serverTimestamp(),
  }));
  await assertFails(getDoc(doc(alice, 'blocks/bob')));
});

test('a signed-in user can create their own report and nobody can read it', async () => {
  const alice = dbFor('alice');
  const bob = dbFor('bob');
  await assertSucceeds(setDoc(doc(alice, 'reports/r1'), reportData()));
  await assertSucceeds(setDoc(doc(alice, 'reports/r-artist'), reportData({
    targetType: 'artist',
    targetId: 'artist1',
    reason: 'other',
  })));
  await assertSucceeds(setDoc(doc(alice, 'reports/r2'), reportData({
    targetType: 'comment',
    targetId: 'c1',
    reason: 'sexual',
    note: 'x'.repeat(500),
    songId: 'song1',
    targetOwnerId: 'bob',
  })));
  await assertSucceeds(setDoc(doc(alice, 'reports/r3'), reportData({
    targetType: 'comment',
    targetId: 'c2',
    reason: 'copyright_impersonation',
    songId: 'song2',
  })));
  await assertFails(setDoc(doc(alice, 'reports/r3b'), reportData({
    targetType: 'comment',
    targetId: 'c2',
    artistId: 'artist1',
  })));
  await assertFails(setDoc(doc(alice, 'reports/r3c'), reportData({
    targetType: 'comment',
    targetId: 'c2',
  })));
  for (const reason of [
    'sexual',
    'hate_harassment',
    'violence_self_harm',
    'copyright_impersonation',
    'spam_scam',
    'other',
  ]) {
    await assertSucceeds(setDoc(doc(alice, 'reports/reason-' + reason), reportData({ reason })));
  }

  await assertFails(getDoc(doc(alice, 'reports/r1')));
  await assertFails(getDocs(collection(alice, 'reports')));
  await assertFails(updateDoc(doc(alice, 'reports/r1'), { status: 'closed' }));
  await assertFails(deleteDoc(doc(alice, 'reports/r1')));
  await assertFails(getDoc(doc(bob, 'reports/r1')));
  await assertFails(setDoc(doc(bob, 'reports/r4'), reportData({ reporterUid: 'alice' })));
  await assertFails(setDoc(doc(dbFor(null), 'reports/r5'), reportData()));
  await assertFails(setDoc(doc(alice, 'reports/r6'), reportData({ targetType: 'user' })));
  await assertFails(setDoc(doc(alice, 'reports/r7'), reportData({ reason: 'spam' })));
  await assertFails(setDoc(doc(alice, 'reports/r8'), reportData({ status: 'closed' })));
  await assertFails(setDoc(doc(alice, 'reports/r9'), reportData({ note: 'x'.repeat(501) })));
  await assertFails(setDoc(doc(alice, 'reports/r10'), reportData({ songId: 'song1' })));
  await assertFails(setDoc(doc(alice, 'reports/r11'), reportData({ targetId: '' })));
  await assertFails(setDoc(doc(alice, 'reports/r12'), reportData({ reporterUid: 'bob' })));
});

test('a participant can file a dm_message report and nobody can read it', async () => {
  await seed(async (db) => {
    await setDoc(doc(db, 'conversations/c1'), {
      id: 'c1',
      type: 'direct',
      participants: ['alice', 'bob'],
      createdBy: 'alice',
      createdAt: now,
      updatedAt: now,
      lastMessageAt: null,
      lastMessagePreview: null,
    });
    await setDoc(doc(db, 'conversations/c2'), {
      id: 'c2',
      type: 'direct',
      participants: ['alice', 'carol'],
      createdBy: 'alice',
      createdAt: now,
      updatedAt: now,
      lastMessageAt: null,
      lastMessagePreview: null,
    });
    await setDoc(doc(db, 'messages/m1'), {
      id: 'm1',
      conversationId: 'c1',
      senderId: 'bob',
      content: 'hey',
      createdAt: now,
      readBy: ['bob'],
      deletedAt: null,
    });
    await setDoc(doc(db, 'messages/m2'), {
      id: 'm2',
      conversationId: 'c2',
      senderId: 'carol',
      content: 'other thread',
      createdAt: now,
      readBy: ['carol'],
      deletedAt: null,
    });
  });

  const alice = dbFor('alice');
  const bob = dbFor('bob');
  const carol = dbFor('carol');

  await assertSucceeds(setDoc(doc(alice, 'reports/dm1'), dmReport()));
  await assertFails(setDoc(doc(alice, 'reports/dm-uid'), dmReport({ reporterUid: 'bob' })));
  await assertFails(setDoc(doc(alice, 'reports/dm-extra'), dmReport({ note: 'nope' })));
  await assertFails(setDoc(doc(alice, 'reports/dm-reason'), dmReport({ reason: 'spam' })));
  await assertFails(setDoc(doc(carol, 'reports/dm-outsider'), dmReport({ reporterUid: 'carol' })));
  await assertFails(setDoc(doc(alice, 'reports/dm-mismatch'), dmReport({
    targetId: 'm1',
    messageId: 'm2',
  })));
  await assertFails(setDoc(doc(alice, 'reports/dm-other-thread'), dmReport({
    targetId: 'm2',
    messageId: 'm2',
    threadId: 'c1',
  })));
  await assertFails(setDoc(doc(alice, 'reports/dm-clock'), dmReport({ createdAt: now })));
  await assertFails(setDoc(doc(alice, 'reports/dm-owner'), dmReport({ targetOwnerId: 'carol' })));
  await assertSucceeds(setDoc(doc(alice, 'reports/dm-child'), dmReport({ reason: 'child_safety' })));

  await assertFails(getDoc(doc(alice, 'reports/dm1')));
  await assertFails(getDocs(collection(alice, 'reports')));
  await assertFails(getDoc(doc(bob, 'reports/dm1')));
  await assertFails(updateDoc(doc(alice, 'reports/dm1'), { status: 'closed' }));
  await assertFails(deleteDoc(doc(alice, 'reports/dm1')));
});

test('clients cannot read or write report rate limits', async () => {
  await seed(async (db) => {
    await setDoc(doc(db, 'reportRateLimits/alice'), { count: 3 });
  });
  for (const uid of [null, 'alice', 'bob']) {
    const client = dbFor(uid);
    await assertFails(getDoc(doc(client, 'reportRateLimits/alice')));
    await assertFails(getDocs(collection(client, 'reportRateLimits')));
    await assertFails(setDoc(doc(client, 'reportRateLimits/alice'), { count: 0 }));
    await assertFails(updateDoc(doc(client, 'reportRateLimits/alice'), { count: 0 }));
    await assertFails(deleteDoc(doc(client, 'reportRateLimits/alice')));
  }
});

test('clients cannot read or write funnelEvents', async () => {
  await seed(async (db) => {
    await setDoc(doc(db, 'funnelEvents/alice_signed_up'), {
      uid: 'alice',
      event: 'signed_up',
      at: now,
      props: {},
      platform: 'web',
    });
    await setDoc(doc(db, 'funnelEvents/playAuto1'), {
      uid: 'alice',
      event: 'play',
      at: now,
      props: { songId: 'song1' },
      platform: 'web',
    });
  });
  for (const uid of [null, 'alice', 'bob']) {
    const client = dbFor(uid);
    await assertFails(getDoc(doc(client, 'funnelEvents/alice_signed_up')));
    await assertFails(getDoc(doc(client, 'funnelEvents/playAuto1')));
    await assertFails(getDocs(collection(client, 'funnelEvents')));
    await assertFails(setDoc(doc(client, 'funnelEvents/playAuto2'), {
      uid: 'alice',
      event: 'play',
      at: now,
      props: { songId: 'song1' },
      platform: 'ios',
    }));
    await assertFails(updateDoc(doc(client, 'funnelEvents/alice_signed_up'), { platform: 'ios' }));
    await assertFails(updateDoc(doc(client, 'funnelEvents/playAuto1'), { platform: 'ios' }));
    await assertFails(deleteDoc(doc(client, 'funnelEvents/alice_signed_up')));
    await assertFails(getDoc(doc(client, 'funnelEvents/alice_signed_up/nested/secret')));
    await assertFails(setDoc(doc(client, 'funnelEvents/alice_signed_up/nested/secret'), { uid: 'alice' }));
  }
});

test('catch-all denies unknown collections', async () => {
  await assertFails(getDoc(doc(dbFor(null), 'secrets/one')));
  await assertFails(setDoc(doc(dbFor('alice'), 'secrets/one'), { leak: true }));
  await assertFails(getDoc(doc(dbFor(null), 'musicgptTasks/task-1')));
  await assertFails(getDocs(collection(dbFor('alice'), 'musicgptTasks')));
  await assertFails(setDoc(doc(dbFor('alice'), 'musicgptTasks/task-1'), { uid: 'alice' }));
  await assertFails(updateDoc(doc(dbFor('alice'), 'musicgptTasks/task-1'), { uid: 'alice' }));
  await assertFails(deleteDoc(doc(dbFor('alice'), 'musicgptTasks/task-1')));
});

test('live chat messages are public reads and admin-sdk writes', async () => {
  const visible = {
    authorId: 'alice',
    authorName: 'Ada',
    authorPhotoUrl: null,
    text: 'hello',
    createdAt: now,
    replyToId: null,
    replyToName: null,
    replyToText: null,
    likeCount: 1,
    reportCount: 0,
    hidden: false,
    removedReason: null,
  };
  await seed(async (db) => {
    await setDoc(doc(db, 'liveChatMessages/visible'), visible);
    await setDoc(doc(db, 'liveChatMessages/hidden'), {
      ...visible,
      text: 'removed',
      hidden: true,
      removedReason: 'admin',
    });
    await setDoc(doc(db, 'liveChatMessages/visible/likes/alice'), {
      uid: 'alice',
      scope: 'liveChat',
      createdAt: now,
    });
    await setDoc(doc(db, 'liveChatRate/alice'), { stamps: [1] });
    await setDoc(doc(db, 'home/pinned'), { songs: [], updatedAt: now });
  });

  for (const uid of [null, 'alice', 'bob']) {
    const client = dbFor(uid);
    await assertSucceeds(getDoc(doc(client, 'liveChatMessages/visible')));
    await assertFails(getDoc(doc(client, 'liveChatMessages/hidden')));
    await assertFails(getDocs(collection(client, 'liveChatMessages')));
    await assertSucceeds(getDocs(query(
      collection(client, 'liveChatMessages'),
      where('hidden', '==', false),
      orderBy('createdAt', 'desc'),
      limit(10)
    )));
    await assertFails(setDoc(doc(client, 'liveChatMessages/new'), visible));
    await assertFails(updateDoc(doc(client, 'liveChatMessages/visible'), { text: 'nope' }));
    await assertFails(updateDoc(doc(client, 'liveChatMessages/visible'), { likeCount: increment(1) }));
    await assertFails(deleteDoc(doc(client, 'liveChatMessages/visible')));
    await assertFails(setDoc(doc(client, 'liveChatMessages/visible/likes/alice'), { uid: 'alice' }));
    await assertFails(setDoc(doc(client, 'liveChatMessages/visible/reports/bob'), { uid: 'bob' }));
    await assertFails(getDoc(doc(client, 'liveChatRate/alice')));
    await assertFails(setDoc(doc(client, 'liveChatRate/alice'), { stamps: [] }));
    await assertSucceeds(getDoc(doc(client, 'home/pinned')));
    await assertFails(setDoc(doc(client, 'home/pinned'), { songs: [] }));
  }

  await assertSucceeds(getDoc(doc(dbFor('alice'), 'liveChatMessages/visible/likes/alice')));
  await assertFails(getDoc(doc(dbFor('bob'), 'liveChatMessages/visible/likes/alice')));
  await assertFails(getDoc(doc(dbFor(null), 'liveChatMessages/visible/likes/alice')));
});

test('stories collections are admin-sdk only', async () => {
  await testEnv.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await setDoc(doc(db, 'stories/story-1'), {
      artistId: 'artist-1',
      ownerId: 'alice',
      imageUrl: 'https://example.com/story.jpg',
      status: 'live',
    });
    await setDoc(doc(db, 'storySeen/alice'), { storyIds: ['story-1'] });
    await setDoc(doc(db, 'storyReports/story-1_bob'), { storyId: 'story-1', reporterUid: 'bob' });
  });

  for (const uid of [null, 'alice', 'bob']) {
    const client = dbFor(uid);
    await assertFails(getDoc(doc(client, 'stories/story-1')));
    await assertFails(getDocs(collection(client, 'stories')));
    await assertFails(setDoc(doc(client, 'stories/story-2'), { ownerId: uid || 'anon' }));
    await assertFails(getDoc(doc(client, 'storySeen/alice')));
    await assertFails(setDoc(doc(client, 'storySeen/alice'), { storyIds: [] }));
    await assertFails(getDoc(doc(client, 'storyReports/story-1_bob')));
    await assertFails(setDoc(doc(client, 'storyReports/story-1_alice'), { reporterUid: 'alice' }));
  }
});

test('song helper sessions are owner-read and server-write', async () => {
  await seed(async db => {
    await setDoc(doc(db, 'songHelperSessions/session-1'), {
      id: 'session-1',
      ownerId: 'alice',
      artistId: 'artist1',
      currentVersionId: null,
      currentVersionNumber: 0,
    });
    await setDoc(doc(db, 'songHelperSessions/session-1/messages/m1'), {
      ownerId: 'alice',
      role: 'user',
      text: 'late night drive',
    });
    await setDoc(doc(db, 'songHelperSessions/session-1/versions/v1'), {
      ownerId: 'alice',
      number: 1,
      prompt: 'late night drive',
    });
    await setDoc(doc(db, 'songHelperQuota/alice'), { dayKey: '2026-12-29', dayCount: 1 });
  });

  await assertSucceeds(getDoc(doc(dbFor('alice'), 'songHelperSessions/session-1')));
  await assertSucceeds(getDoc(doc(dbFor('alice'), 'songHelperSessions/session-1/messages/m1')));
  await assertSucceeds(getDoc(doc(dbFor('alice'), 'songHelperSessions/session-1/versions/v1')));
  await assertFails(getDoc(doc(dbFor('bob'), 'songHelperSessions/session-1')));
  await assertFails(getDoc(doc(dbFor('bob'), 'songHelperSessions/session-1/messages/m1')));
  await assertFails(getDoc(doc(dbFor(null), 'songHelperSessions/session-1')));
  await assertFails(setDoc(doc(dbFor('alice'), 'songHelperSessions/session-2'), { ownerId: 'alice' }));
  await assertFails(setDoc(doc(dbFor('alice'), 'songHelperSessions/session-1/messages/m2'), { text: 'hi' }));
  await assertFails(getDoc(doc(dbFor('alice'), 'songHelperQuota/alice')));
});

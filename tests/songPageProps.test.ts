import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { Timestamp as AdminTimestamp } from 'firebase-admin/firestore';
import { ownerGenerationClientRef } from '../lib/songs/songPageProps';

const CREATED = 1_700_000_000_000;
const UPDATED = 1_700_000_100_000;
const COVER = 1_700_000_200_000;
const CONV = 'conv-1';

class MillisStamp {
  constructor(private readonly ms: number) {}
  toMillis(): number {
    return this.ms;
  }
}

function assertPlain(value: unknown, path = 'props'): void {
  if (value == null || typeof value !== 'object') return;
  const proto = Object.getPrototypeOf(value);
  const expected = Array.isArray(value) ? Array.prototype : Object.prototype;
  assert.equal(proto, expected, `${path} is a class instance`);
  const record = value as { toMillis?: unknown; toDate?: unknown };
  assert.equal(typeof record.toMillis, 'undefined', `${path} still has toMillis`);
  assert.equal(typeof record.toDate, 'undefined', `${path} still has toDate`);
  assert.equal(value instanceof Date, false, `${path} is a Date`);
  if (Array.isArray(value)) {
    value.forEach((item, index) => assertPlain(item, `${path}[${index}]`));
    return;
  }
  for (const [key, child] of Object.entries(value)) {
    assertPlain(child, `${path}.${key}`);
  }
}

describe('owner song page generation props', () => {
  it('serializes Firestore timestamps inside generation.output.metadata', () => {
    const metadata = {
      [`conversion_${CONV}_lyrics`]: {
        lyrics: 'night bus',
        subtype: 'lyrics',
        updatedAt: AdminTimestamp.fromMillis(UPDATED),
      },
      album_cover_generation: {
        subtype: 'album_cover',
        updatedAt: AdminTimestamp.fromMillis(COVER),
      },
    };
    assert.equal(typeof metadata[`conversion_${CONV}_lyrics`].updatedAt.toMillis, 'function');
    assert.notEqual(Object.getPrototypeOf(metadata[`conversion_${CONV}_lyrics`].updatedAt), Object.prototype);

    const props = ownerGenerationClientRef({
      id: 'gen-1',
      status: 'completed',
      createdAt: AdminTimestamp.fromMillis(CREATED),
      providerConversionIds: [CONV],
      providerFailedConversions: null,
      parameters: { job: 'sing_over', purpose: 'voice_change', sourceVersionId: 'ver-1' },
      output: { metadata },
    });

    assertPlain(props);
    assert.deepEqual(structuredClone(props), props);
    assert.deepEqual(JSON.parse(JSON.stringify(props)), props);
    assert.equal(props.createdAtMs, CREATED);
    assert.equal('createdAt' in props, false);
    assert.equal(props.parameters?.job, 'sing_over');
    assert.equal(props.parameters?.purpose, 'voice_change');
    assert.deepEqual(props.providerConversionIds, [CONV]);

    const lyrics = props.output?.metadata?.[`conversion_${CONV}_lyrics`] as {
      lyrics?: string;
      updatedAt?: unknown;
    };
    const cover = props.output?.metadata?.album_cover_generation as { updatedAt?: unknown };
    assert.equal(lyrics.lyrics, 'night bus');
    assert.equal(lyrics.updatedAt, UPDATED);
    assert.equal(cover.updatedAt, COVER);
  });

  it('serializes a toMillis class instance inside null-prototype metadata', () => {
    const lyrics = Object.create(null) as Record<string, unknown>;
    lyrics.lyrics = 'hold the note';
    lyrics.updatedAt = new MillisStamp(UPDATED);
    const metadata = Object.create(null) as Record<string, unknown>;
    metadata[`conversion_${CONV}_lyrics`] = lyrics;

    const props = ownerGenerationClientRef({
      id: 'gen-2',
      status: 'completed',
      parameters: { sourceVersionId: new MillisStamp(CREATED) },
      output: { metadata },
    });

    assertPlain(props);
    assert.deepEqual(structuredClone(props), props);
    const saved = props.output?.metadata?.[`conversion_${CONV}_lyrics`] as {
      lyrics?: string;
      updatedAt?: unknown;
    };
    assert.equal(saved.lyrics, 'hold the note');
    assert.equal(saved.updatedAt, UPDATED);
    assert.equal(props.parameters?.sourceVersionId, CREATED);
    assert.equal(props.createdAtMs, null);
    assert.equal(props.output?.metadata == null, false);
  });

  it('keeps missing metadata null', () => {
    assert.equal(
      ownerGenerationClientRef({ id: 'gen-3', status: 'pending' }).output?.metadata ?? null,
      null
    );
    assert.deepEqual(
      ownerGenerationClientRef({ id: 'gen-4', status: 'completed', output: { metadata: {} } }).output
        ?.metadata,
      {}
    );
  });

  it('song page passes the sanitized generation ref to SongOwnerActions', () => {
    const page = readFileSync('app/songs/[id]/page.tsx', 'utf8');
    const helper = readFileSync('lib/songs/songPageProps.ts', 'utf8');
    assert.match(page, /ownerGenerationClientRef\(generation\)/);
    assert.equal(page.includes('generation.output?.metadata as Record'), false);
    assert.match(helper, /toPlain\(generation\.output\.metadata\)/);
  });

  it('keeps a compact song header with a bare Share icon', () => {
    const stage = readFileSync('components/songs/SongStage.tsx', 'utf8');
    const share = readFileSync('components/songs/ShareButton.tsx', 'utf8');
    assert.match(stage, /song-stage-title/);
    assert.match(stage, /aria-label=\{playingThis \? 'Pause' : 'Play'\}/);
    assert.match(share, /aria-label="Share"/);
    assert.equal(share.includes('listen-btn-ghost'), false);
    assert.equal(share.includes('>Share<'), false);
    const header = stage.slice(
      stage.indexOf('flex items-center justify-between'),
      stage.indexOf('<PlayCount')
    );
    assert.match(header, /<ShareButton/);
    assert.match(header, /listen-btn-primary song-stage-play/);
    assert.match(header, /<ArtistFace/);
    assert.match(header, /<MaybeArtistLink[\s\S]*<ArtistFace/);
    assert.match(header, /flex-row items-center gap-2/);
    assert.match(header, /song-stage-actions/);
    assert.match(header, /artistFaceSources\(artistPhotoUrl, \[\]\)/);
    assert.match(readFileSync('app/globals.css', 'utf8'), /\.song-stage-actions[\s\S]*?margin-right:\s*-12px/);
    assert.match(readFileSync('app/globals.css', 'utf8'), /\.listen-btn-primary\.song-stage-play[\s\S]*?padding:\s*0/);
    assert.match(stage, /<Play className="ml-0.5 h-5 w-5"/);
    assert.match(stage, /<Pause className="h-5 w-5"/);
    assert.equal(stage.includes(">{playingThis ? 'Pause' : 'Play'}<"), false);
  });

  it('hides post-creation Fix a section, Remix, and Change voice actions', () => {
    const actions = readFileSync('components/songs/SongOwnerActions.tsx', 'utf8');
    const page = readFileSync('app/songs/[id]/page.tsx', 'utf8');
    assert.equal(actions.includes('SongEditPanel'), false);
    assert.equal(actions.includes('Fix a section'), false);
    assert.equal(actions.includes('Change voice'), false);
    assert.match(actions, /DeleteSongButton/);
    assert.match(page, /SongOwnerActions/);
    assert.equal(page.includes('SongEditPanel'), false);
  });
});

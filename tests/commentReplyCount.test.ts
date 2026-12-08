import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { HttpError } from '../lib/api/requireAuth';
import { commentClientPayload } from '../lib/comments/author';
import {
  chunkReplyCountUpdates,
  parseReplyCountBackfillArgs,
  planReplyCountUpdates,
  readReplyCount,
  REPLY_COUNT_BATCH_LIMIT,
  type ReplyCountSourceDoc,
} from '../lib/comments/replyCount';
import { setAdminDbForTests } from '../lib/firebase/admin';
import { adminCreateComment, adminListComments } from '../lib/server/commentsAdmin';

afterEach(() => {
  setAdminDbForTests(null);
});

describe('replyCount readers', () => {
  it('falls back to 0 when the field is missing, negative, or not a number', () => {
    assert.equal(readReplyCount(undefined), 0);
    assert.equal(readReplyCount(null), 0);
    assert.equal(readReplyCount('3'), 0);
    assert.equal(readReplyCount(-2), 0);
    assert.equal(readReplyCount(4.9), 4);
    const payload = commentClientPayload({
      id: 'c1',
      targetType: 'song',
      targetId: 'song-1',
      authorId: 'ada',
      content: 'hi',
      parentCommentId: null,
      createdAt: 1,
      updatedAt: 1,
      deletedAt: null,
      deleted: false,
    });
    assert.equal(payload.replyCount, 0);
    assert.equal(commentClientPayload({ ...payload, replyCount: 6 }).replyCount, 6);
  });
});

describe('replyCount backfill plan', () => {
  it('counts tombstones, skips hidden deletedAt replies, and skips correct values', () => {
    const docs: ReplyCountSourceDoc[] = [
      { id: 'top', data: { parentCommentId: null, replyCount: 1 } },
      { id: 'live', data: { parentCommentId: 'top', deletedAt: null, content: 'hi' } },
      { id: 'tomb', data: { parentCommentId: 'top', deleted: true } },
      { id: 'hidden', data: { parentCommentId: 'top', deletedAt: { seconds: 1 } } },
      { id: 'zero', data: { parentCommentId: null } },
      { id: 'same', data: { parentCommentId: null, replyCount: 0 } },
      { id: 'orphan', data: { parentCommentId: 'missing', content: 'x' } },
    ];
    const updates = planReplyCountUpdates(docs);
    assert.deepEqual(
      updates.map(update => [update.id, update.from, update.replyCount]),
      [
        ['top', 1, 2],
        ['zero', null, 0],
      ]
    );
    const corrected = docs.map(doc => {
      const next = updates.find(update => update.id === doc.id);
      return next ? { ...doc, data: { ...doc.data, replyCount: next.replyCount } } : doc;
    });
    assert.deepEqual(planReplyCountUpdates(corrected), []);
  });

  it('writes at most 400 comment updates per batch', () => {
    const docs: ReplyCountSourceDoc[] = Array.from({ length: REPLY_COUNT_BATCH_LIMIT + 1 }, (_, i) => ({
      id: `c${i}`,
      data: { parentCommentId: null },
    }));
    const chunks = chunkReplyCountUpdates(planReplyCountUpdates(docs));
    assert.equal(chunks.length, 2);
    assert.equal(chunks[0]?.length, 400);
    assert.equal(chunks[1]?.length, 1);
  });

  it('parses project ids and defaults to dry-run', () => {
    assert.deepEqual(parseReplyCountBackfillArgs(['--project', 'stream-dev']), {
      ok: true,
      projectId: 'stream-dev-48098',
      dryRun: true,
    });
    assert.deepEqual(parseReplyCountBackfillArgs(['--project', 'stream-web-prod', '--apply']), {
      ok: true,
      projectId: 'stream-prod-864df',
      dryRun: false,
    });
    assert.equal(parseReplyCountBackfillArgs(['--apply']).ok, false);
    assert.equal(parseReplyCountBackfillArgs(['--project', 'stream-dev', '--dry-run', '--apply']).ok, false);
  });
});

function memoryComments() {
  const rows = new Map<string, Record<string, unknown>>();
  let seq = 0;

  function apply(id: string, data: Record<string, unknown>, merge: boolean) {
    const current = rows.get(id);
    const base: Record<string, unknown> = merge && current ? { ...current } : {};
    for (const [key, value] of Object.entries(data)) {
      const sentinel = value as { methodName?: string; operand?: number } | null;
      if (
        sentinel &&
        typeof sentinel === 'object' &&
        sentinel.methodName === 'FieldValue.increment' &&
        typeof sentinel.operand === 'number'
      ) {
        const prev = typeof base[key] === 'number' ? base[key] : 0;
        base[key] = prev + sentinel.operand;
      } else {
        base[key] = value;
      }
    }
    rows.set(id, base);
  }

  function ref(id: string) {
    return {
      id,
      path: `comments/${id}`,
      async get() {
        const data = rows.get(id);
        return {
          id,
          exists: data !== undefined,
          data: () => (data ? { ...data } : undefined),
          get(field: string) {
            return data ? data[field] : undefined;
          },
        };
      },
      async set(data: Record<string, unknown>) {
        apply(id, data, false);
      },
    };
  }

  const db = {
    collection() {
      return {
        doc(id?: string) {
          return ref(id ?? `gen-${++seq}`);
        },
        where(field: string, _op: string, value: unknown) {
          return {
            async get() {
              return {
                docs: [...rows.entries()]
                  .filter(([, data]) => data[field] === value)
                  .map(([id, data]) => ({ id, data: () => ({ ...data }) })),
              };
            },
          };
        },
      };
    },
    async runTransaction<T>(
      fn: (tx: {
        get: (docRef: ReturnType<typeof ref>) => Promise<Awaited<ReturnType<ReturnType<typeof ref>['get']>>>;
        set: (docRef: ReturnType<typeof ref>, data: Record<string, unknown>) => void;
        update: (docRef: ReturnType<typeof ref>, data: Record<string, unknown>) => void;
      }) => Promise<T>
    ): Promise<T> {
      const pending: Array<() => void> = [];
      const result = await fn({
        get(docRef) {
          return docRef.get();
        },
        set(docRef, data) {
          pending.push(() => apply(docRef.id, data, false));
        },
        update(docRef, data) {
          pending.push(() => apply(docRef.id, data, true));
        },
      });
      for (const write of pending) write();
      return result;
    },
  };

  return { db, rows };
}

describe('replyCount writes', () => {
  it('initializes a top-level comment at 0 and increments the parent for a reply', async () => {
    const memory = memoryComments();
    setAdminDbForTests(memory.db);
    const top = await adminCreateComment('song', 'song-1', 'ada', 'hello');
    assert.equal(top.replyCount, 0);
    assert.equal(memory.rows.get(top.id)?.replyCount, 0);
    assert.equal(top.parentCommentId, null);

    const reply = await adminCreateComment('song', 'song-1', 'bea', 'reply', top.id);
    assert.equal(reply.parentCommentId, top.id);
    assert.equal(reply.replyCount, 0);
    assert.equal(memory.rows.get(reply.id)?.replyCount, undefined);
    assert.equal(memory.rows.get(top.id)?.replyCount, 1);
    assert.equal(memory.rows.get(top.id)?.lastReplyId, reply.id);

    const page = await adminListComments('song', 'song-1', 20, null);
    const listed = page.comments.find(comment => comment.id === top.id);
    assert.equal(listed?.replyCount, 1);

    memory.rows.set('bare', {
      targetType: 'song',
      targetId: 'song-1',
      parentCommentId: null,
      authorId: 'cara',
      content: 'old',
      deleted: false,
      createdAt: top.createdAt,
    });
    const old = await adminListComments('song', 'song-1', 20, null);
    assert.equal(old.comments.find(comment => comment.id === 'bare')?.replyCount, 0);
  });

  it('rejects a reply whose parent is missing or on another target', async () => {
    const memory = memoryComments();
    setAdminDbForTests(memory.db);
    await assert.rejects(
      () => adminCreateComment('song', 'song-1', 'ada', 'nope', 'missing'),
      (error: unknown) => error instanceof HttpError && error.status === 400
    );
    assert.equal(memory.rows.size, 0);

    const top = await adminCreateComment('artist', 'artist-1', 'ada', 'hello');
    await assert.rejects(
      () => adminCreateComment('song', 'song-1', 'bea', 'reply', top.id),
      (error: unknown) => error instanceof HttpError && error.status === 400
    );
    assert.equal(memory.rows.get(top.id)?.replyCount, 0);
  });
});

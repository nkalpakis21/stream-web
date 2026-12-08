#!/usr/bin/env tsx
/**
 * Set replyCount on every top-level comment from the replies that still show.
 *
 * Dry-run is the default. It prints the planned writes and does not change
 * Firestore. --apply writes replyCount in batches of at most 400. Running it
 * again is a no-op once the stored numbers match.
 *
 * Tombstones (the "deleted" line) count. Hard-deleted replies are already
 * gone. A reply with deletedAt set is hidden on the web and is not counted.
 *
 * Credentials must be for the project you name. A mismatched project_id
 * refuses to run. Do not point this at production until the CTO says so.
 *
 *   tsx scripts/backfill-comment-reply-count.ts --project stream-dev
 *   tsx scripts/backfill-comment-reply-count.ts --project stream-dev --dry-run
 *   tsx scripts/backfill-comment-reply-count.ts --project stream-dev-48098 --apply
 *   tsx scripts/backfill-comment-reply-count.ts --project stream-prod --dry-run
 *   tsx scripts/backfill-comment-reply-count.ts --project stream-web-prod --apply
 *
 * stream-dev project: stream-dev-48098
 * stream-prod / stream-web-prod project: stream-prod-864df
 *
 * stream-dev creds: FIREBASE_SERVICE_ACCOUNT_STREAM_DEV, or
 * serviceAccountKey.dev.json, or FIREBASE_SERVICE_ACCOUNT whose project_id
 * is stream-dev-48098.
 * stream-prod creds: FIREBASE_SERVICE_ACCOUNT_PROD, or serviceAccountKey.json,
 * or FIREBASE_SERVICE_ACCOUNT whose project_id is stream-prod-864df.
 */

import { existsSync, readFileSync } from 'fs';
import { resolve } from 'path';
import * as admin from 'firebase-admin';
import {
  chunkReplyCountUpdates,
  formatReplyCountUpdate,
  parseReplyCountBackfillArgs,
  planReplyCountUpdates,
  summarizeReplyCountBackfill,
  type ReplyCountSourceDoc,
} from '../lib/comments/replyCount';

const PAGE_SIZE = 400;

type ServiceAccount = {
  project_id?: string;
  client_email?: string;
  private_key?: string;
};

function usage(): void {
  console.error(
    'Usage: tsx scripts/backfill-comment-reply-count.ts --project <id> [--dry-run] [--apply]'
  );
}

function parseAccount(text: string, label: string): ServiceAccount {
  try {
    const parsed = JSON.parse(text) as ServiceAccount;
    if (!parsed || typeof parsed !== 'object') throw new Error('not an object');
    return parsed;
  } catch {
    console.error(`${label} is not valid JSON. Refusing to run.`);
    process.exit(1);
  }
}

function assertAccount(account: ServiceAccount, projectId: string, label: string): void {
  if (account.project_id !== projectId) {
    console.error(
      `${label} project_id is ${account.project_id ?? 'missing'}, expected ${projectId}. Refusing to run.`
    );
    process.exit(1);
  }
  if (!account.client_email || !account.private_key) {
    console.error(`${label} is missing client_email or private_key. Refusing to run.`);
    process.exit(1);
  }
}

function readFileAccount(path: string, label: string): ServiceAccount | null {
  if (!existsSync(path)) return null;
  return parseAccount(readFileSync(path, 'utf8'), label);
}

function loadServiceAccount(projectId: string): ServiceAccount {
  const dedicatedEnv =
    projectId === 'stream-dev-48098'
      ? 'FIREBASE_SERVICE_ACCOUNT_STREAM_DEV'
      : projectId === 'stream-prod-864df'
        ? 'FIREBASE_SERVICE_ACCOUNT_PROD'
        : null;
  const dedicatedFile =
    projectId === 'stream-dev-48098'
      ? 'serviceAccountKey.dev.json'
      : projectId === 'stream-prod-864df'
        ? 'serviceAccountKey.json'
        : null;

  if (dedicatedEnv && process.env[dedicatedEnv]) {
    const account = parseAccount(process.env[dedicatedEnv] ?? '', dedicatedEnv);
    assertAccount(account, projectId, dedicatedEnv);
    console.log(`Credentials: ${dedicatedEnv} (${account.project_id})`);
    return account;
  }

  if (dedicatedFile) {
    const fromFile = readFileAccount(resolve(process.cwd(), dedicatedFile), dedicatedFile);
    if (fromFile) {
      assertAccount(fromFile, projectId, dedicatedFile);
      console.log(`Credentials: ${dedicatedFile} (${fromFile.project_id})`);
      return fromFile;
    }
  }

  const pathEnv = process.env.FIREBASE_SERVICE_ACCOUNT_PATH;
  if (pathEnv) {
    const account = readFileAccount(resolve(process.cwd(), pathEnv), 'FIREBASE_SERVICE_ACCOUNT_PATH');
    if (account?.project_id === projectId) {
      assertAccount(account, projectId, 'FIREBASE_SERVICE_ACCOUNT_PATH');
      console.log(`Credentials: FIREBASE_SERVICE_ACCOUNT_PATH (${account.project_id})`);
      return account;
    }
  }

  const gac = process.env.GOOGLE_APPLICATION_CREDENTIALS;
  if (gac) {
    const account = readFileAccount(resolve(gac), 'GOOGLE_APPLICATION_CREDENTIALS');
    if (account?.project_id === projectId) {
      assertAccount(account, projectId, 'GOOGLE_APPLICATION_CREDENTIALS');
      console.log(`Credentials: GOOGLE_APPLICATION_CREDENTIALS (${account.project_id})`);
      return account;
    }
  }

  if (process.env.FIREBASE_SERVICE_ACCOUNT) {
    const account = parseAccount(process.env.FIREBASE_SERVICE_ACCOUNT, 'FIREBASE_SERVICE_ACCOUNT');
    if (account.project_id === projectId) {
      assertAccount(account, projectId, 'FIREBASE_SERVICE_ACCOUNT');
      console.log(`Credentials: FIREBASE_SERVICE_ACCOUNT (${account.project_id})`);
      return account;
    }
    console.error(
      `FIREBASE_SERVICE_ACCOUNT is for ${account.project_id ?? 'unknown'}, not ${projectId}. Refusing to run.`
    );
    process.exit(1);
  }

  for (const file of ['serviceAccountKey.dev.json', 'serviceAccountKey.json']) {
    const account = readFileAccount(resolve(process.cwd(), file), file);
    if (account?.project_id === projectId) {
      assertAccount(account, projectId, file);
      console.log(`Credentials: ${file} (${account.project_id})`);
      return account;
    }
  }

  console.error(
    `No credentials for ${projectId}. Set FIREBASE_SERVICE_ACCOUNT, GOOGLE_APPLICATION_CREDENTIALS, or add a service account JSON whose project_id matches.`
  );
  process.exit(1);
}

async function loadComments(db: admin.firestore.Firestore): Promise<ReplyCountSourceDoc[]> {
  const docs: ReplyCountSourceDoc[] = [];
  let cursor: admin.firestore.QueryDocumentSnapshot | undefined;
  for (;;) {
    let query = db
      .collection('comments')
      .orderBy(admin.firestore.FieldPath.documentId())
      .limit(PAGE_SIZE);
    if (cursor) query = query.startAfter(cursor);
    const snap = await query.get();
    if (snap.empty) return docs;
    for (const doc of snap.docs) {
      docs.push({ id: doc.id, data: doc.data() });
    }
    if (snap.size < PAGE_SIZE) return docs;
    const last = snap.docs[snap.docs.length - 1];
    if (cursor && last.id === cursor.id) {
      throw new Error('comment page did not advance');
    }
    cursor = last;
  }
}

async function applyUpdates(
  db: admin.firestore.Firestore,
  updates: ReturnType<typeof planReplyCountUpdates>
): Promise<number> {
  const chunks = chunkReplyCountUpdates(updates);
  for (const chunk of chunks) {
    const batch = db.batch();
    for (const update of chunk) {
      batch.update(db.collection('comments').doc(update.id), { replyCount: update.replyCount });
    }
    await batch.commit();
  }
  return chunks.length;
}

async function main(): Promise<void> {
  const args = parseReplyCountBackfillArgs(process.argv.slice(2));
  if (!args.ok) {
    console.error(args.error);
    usage();
    process.exit(1);
  }

  const account = loadServiceAccount(args.projectId);
  const app = admin.initializeApp({
    credential: admin.credential.cert(account as admin.ServiceAccount),
    projectId: args.projectId,
  });
  if (app.options.projectId !== args.projectId) {
    console.error(
      `Initialized ${app.options.projectId ?? 'unknown'}, expected ${args.projectId}. Refusing to run.`
    );
    process.exit(1);
  }

  console.log(`project=${args.projectId} mode=${args.dryRun ? 'dry-run' : 'apply'}`);
  const docs = await loadComments(admin.firestore());
  const updates = planReplyCountUpdates(docs);
  for (const update of updates) console.log(formatReplyCountUpdate(update));
  if (!args.dryRun && updates.length > 0) {
    await applyUpdates(admin.firestore(), updates);
  }
  const summary = summarizeReplyCountBackfill(docs, updates, args.dryRun);
  console.log(
    `scanned=${summary.scanned} topLevel=${summary.topLevel} updates=${summary.updates} unchanged=${summary.unchanged} batches=${args.dryRun ? 0 : chunkReplyCountUpdates(updates).length} dryRun=${summary.dryRun}`
  );
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});

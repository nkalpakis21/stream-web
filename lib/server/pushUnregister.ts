/**
 * POST /api/push/unregister
 * Body: { token: string }
 * Auth: Authorization: Bearer <Firebase ID token>
 *
 * Deletes users/{uid}/pushTokens/{sha256(token)} for the verified caller.
 * The uid always comes from the ID token. A missing document is still 204.
 */

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { errorResponse, HttpError, requireUser } from '@/lib/api/requireAuth';
import { getAdminDb } from '@/lib/firebase/admin';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { applyNoStore, noStoreJson } from '@/lib/http/noStore';
import { pushTokenDocId } from '@/lib/server/expoPush';

const bodySchema = z
  .object({
    token: z.string().trim().min(1),
  })
  .strict();

type TokenVerifier = (idToken: string) => Promise<{ uid: string }>;

let verifyForTests: TokenVerifier | null = null;

export function setPushUnregisterForTests(
  hooks: { verifyToken?: TokenVerifier | null } | null
): void {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('setPushUnregisterForTests is disabled in production');
  }
  verifyForTests = hooks?.verifyToken ?? null;
}

function noStoreEmpty(status: number): NextResponse {
  return applyNoStore(new NextResponse(null, { status }));
}

export async function deleteCallerPushToken(uid: string, token: string): Promise<void> {
  await getAdminDb()
    .collection(COLLECTIONS.users)
    .doc(uid)
    .collection('pushTokens')
    .doc(pushTokenDocId(token))
    .delete();
}

export async function POST(request: NextRequest) {
  try {
    const uid = await requireUser(request, {
      verifyToken: verifyForTests ?? undefined,
    });
    const raw = await request.text();
    if (raw.length > 4096) {
      return noStoreJson({ error: 'Invalid request' }, 400);
    }
    let json: unknown;
    try {
      json = raw ? JSON.parse(raw) : null;
    } catch {
      return noStoreJson({ error: 'Invalid request' }, 400);
    }
    const parsed = bodySchema.safeParse(json);
    if (!parsed.success) {
      return noStoreJson({ error: 'Invalid push token' }, 400);
    }
    await deleteCallerPushToken(uid, parsed.data.token);
    return noStoreEmpty(204);
  } catch (error) {
    if (error instanceof HttpError) return errorResponse(error);
    console.error('[push] unregister', error instanceof Error ? error.message : 'failed');
    return noStoreJson({ error: 'Could not remove that token' }, 500);
  }
}

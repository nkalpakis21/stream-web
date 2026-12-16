import { NextRequest, NextResponse } from 'next/server';
import { noStoreJson } from '@/lib/http/noStore';

export async function readJsonBody(
  request: NextRequest,
  maxChars = 4096
): Promise<{ ok: true; value: unknown } | { ok: false; response: NextResponse }> {
  const raw = await request.text();
  if (raw.length > maxChars) {
    return { ok: false, response: noStoreJson({ error: 'Invalid request' }, 400) };
  }
  try {
    return { ok: true, value: raw ? JSON.parse(raw) : null };
  } catch {
    return { ok: false, response: noStoreJson({ error: 'Invalid request' }, 400) };
  }
}

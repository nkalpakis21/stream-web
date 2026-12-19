/**
 * One automatic retry for transient MusicGPT failures.
 * Moderation, payment, and auth failures are not retried.
 */

export function musicGptStatusFromError(error: unknown): number | null {
  const message = error instanceof Error ? error.message : String(error ?? '');
  const match = message.match(/\b(4\d\d|5\d\d)\b/);
  if (!match) return null;
  const status = Number(match[1]);
  return Number.isFinite(status) ? status : null;
}

export function isTransientMusicGptFailure(input: {
  status?: number | null;
  message?: string | null;
  flagged?: boolean;
}): boolean {
  if (input.flagged) return false;
  const status = input.status ?? musicGptStatusFromError(input.message ?? '');
  if (status === 402 || status === 403 || status === 401 || status === 400 || status === 422) return false;
  if (typeof status === 'number' && status >= 500) return true;
  const message = (input.message ?? '').toLowerCase();
  if (!message) return false;
  if (message.includes('flagged') || message.includes('moderation')) return false;
  return (
    message.includes('timeout') ||
    message.includes('timed out') ||
    message.includes('network') ||
    message.includes('fetch failed') ||
    message.includes('econnreset') ||
    message.includes('503') ||
    message.includes('502') ||
    message.includes('504')
  );
}

export async function withMusicGptRetry<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (!isTransientMusicGptFailure({ message, status: musicGptStatusFromError(error) })) {
      throw error;
    }
    return run();
  }
}

export function webhookFailureIsTransient(body: {
  is_flagged?: boolean;
  reason?: string;
  status?: string;
}): boolean {
  if (body.is_flagged === true) return false;
  const reason = `${body.reason ?? ''} ${body.status ?? ''}`.toLowerCase();
  if (reason.includes('flag') || reason.includes('moderat')) return false;
  if (/\b402\b|\b403\b/.test(reason)) return false;
  return true;
}

/** Report fetch and block write give up so a hung request cannot trap the dialog. */
export const REPORT_FETCH_TIMEOUT_MS = 15_000;
export const BLOCK_WRITE_TIMEOUT_MS = 10_000;

/**
 * The Firestore write kept going after the UI gave up. `late` settles with
 * that write. A later success means the user is blocked and the error should clear.
 */
export class BlockWriteTimeoutError extends Error {
  readonly late: Promise<void>;

  constructor(late: Promise<void>) {
    super('timeout');
    this.name = 'BlockWriteTimeoutError';
    this.late = late;
  }
}

/**
 * Reject when `work` is still pending after `ms`. The original promise is
 * left running and is exposed on BlockWriteTimeoutError.late.
 */
export function rejectOnTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new BlockWriteTimeoutError(work.then(() => undefined)));
    }, ms);
    work.then(
      value => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(value);
      },
      error => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}

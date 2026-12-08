/** Report fetch and block write give up so a hung request cannot trap the dialog. */
export const REPORT_FETCH_TIMEOUT_MS = 15_000;
export const BLOCK_WRITE_TIMEOUT_MS = 10_000;

export function promiseWithTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms);
    work.then(
      value => {
        clearTimeout(timer);
        resolve(value);
      },
      error => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}

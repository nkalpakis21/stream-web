/**
 * Web sign-out must not wait on the viewer-cookie DELETE.
 * The cookie clear runs in the background. A hung or failed request
 * does not delay Firebase sign-out. The token listener clears it again
 * once the user is null.
 */
export function forgetViewerCookie(deleteCookie: () => Promise<void>): void {
  void Promise.resolve()
    .then(deleteCookie)
    .catch(error => {
      console.warn(
        '[auth] viewer cookie delete failed',
        error instanceof Error ? error.message : 'failed'
      );
    });
}

export async function signOutNow(input: {
  clearHint: () => void;
  deleteCookie: () => Promise<void>;
  signOut: () => Promise<void>;
}): Promise<void> {
  input.clearHint();
  forgetViewerCookie(input.deleteCookie);
  await input.signOut();
}

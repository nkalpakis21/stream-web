/**
 * songHelperEnabled on config/mobile.
 * Explicit true/false wins. Missing field stays off.
 * A local or preview override can force the helper on for screenshots.
 */

export function songHelperEnabled(value: unknown, fallbackOn: boolean): boolean {
  if (value === false) return false;
  if (value === true) return true;
  return fallbackOn;
}

export function songHelperFallbackOn(env: {
  vercelEnv?: string;
  nodeEnv?: string;
  explicit?: string;
  forceOn?: string;
} = {}): boolean {
  const force = env.forceOn ?? process.env.SONG_HELPER_FORCE_ON ?? process.env.NEXT_PUBLIC_SONG_HELPER_DEFAULT;
  if (force === 'true') {
    const vercel = env.vercelEnv ?? process.env.VERCEL_ENV;
    if (vercel === 'production') return false;
    return true;
  }
  const explicit = env.explicit ?? process.env.NEXT_PUBLIC_SONG_HELPER_DEFAULT;
  if (explicit === 'true') {
    const vercel = env.vercelEnv ?? process.env.VERCEL_ENV;
    if (vercel === 'production') return false;
    return true;
  }
  return false;
}

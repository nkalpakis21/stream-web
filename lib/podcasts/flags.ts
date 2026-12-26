/**
 * podcastsEnabled on config/mobile.
 * Explicit true/false wins. Missing field: on in preview/dev, off in production
 * until Nick turns the remote flag on.
 */

export function podcastsEnabled(value: unknown, fallbackOn: boolean): boolean {
  if (value === false) return false;
  if (value === true) return true;
  return fallbackOn;
}

export function podcastsFallbackOn(env: {
  vercelEnv?: string;
  nodeEnv?: string;
  explicit?: string;
} = {}): boolean {
  const explicit = env.explicit ?? process.env.NEXT_PUBLIC_PODCASTS_DEFAULT;
  if (explicit === 'false') return false;
  if (explicit === 'true') return true;
  const vercel = env.vercelEnv ?? process.env.VERCEL_ENV;
  if (vercel === 'production') return false;
  if (vercel === 'preview' || vercel === 'development') return true;
  const nodeEnv = env.nodeEnv ?? process.env.NODE_ENV;
  return nodeEnv !== 'production';
}

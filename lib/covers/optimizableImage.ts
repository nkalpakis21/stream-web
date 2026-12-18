/**
 * Hosts next/image is allowed to fetch. Anything else stays a plain image
 * so an unexpected cover URL cannot crash the Home render.
 */
const EXACT_HOSTS = new Set([
  'firebasestorage.googleapis.com',
  'storage.googleapis.com',
  'lalals.s3.amazonaws.com',
  'lalals.s3.us-east-1.amazonaws.com',
  'lh3.googleusercontent.com',
  'fal.media',
]);

export function coverImageHost(url: string): string | null {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return host || null;
  } catch {
    return null;
  }
}

export function isOptimizableCoverUrl(url: string): boolean {
  const host = coverImageHost(url);
  if (!host) return false;
  if (EXACT_HOSTS.has(host)) return true;
  return host.endsWith('.fal.media');
}

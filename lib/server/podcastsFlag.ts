import { getAdminDb, isFirebaseAdminConfigured } from '@/lib/firebase/admin';
import { podcastsEnabled, podcastsFallbackOn } from '@/lib/podcasts/flags';

export async function readPodcastsEnabled(): Promise<boolean> {
  const fallback = podcastsFallbackOn();
  if (!isFirebaseAdminConfigured()) return fallback;
  try {
    const snap = await getAdminDb().collection('config').doc('mobile').get();
    const value = snap.exists ? snap.get('podcastsEnabled') : undefined;
    return podcastsEnabled(value, fallback);
  } catch {
    return fallback;
  }
}

import { getAdminDb, isFirebaseAdminConfigured } from '@/lib/firebase/admin';
import { storiesEnabled, storiesFallbackOn } from '@/lib/stories/flags';

export async function readStoriesEnabled(): Promise<boolean> {
  const fallback = storiesFallbackOn();
  if (!isFirebaseAdminConfigured()) return fallback;
  try {
    const snap = await getAdminDb().collection('config').doc('mobile').get();
    const value = snap.exists ? snap.get('storiesEnabled') : undefined;
    return storiesEnabled(value, fallback);
  } catch {
    return fallback;
  }
}

import { getAdminDb, isFirebaseAdminConfigured } from '@/lib/firebase/admin';
import { songHelperEnabled, songHelperFallbackOn } from '@/lib/songHelper/flags';

export async function readSongHelperEnabled(): Promise<boolean> {
  const fallback = songHelperFallbackOn();
  if (fallback) return true;
  if (!isFirebaseAdminConfigured()) return false;
  try {
    const snap = await getAdminDb().collection('config').doc('mobile').get();
    const value = snap.exists ? snap.get('songHelperEnabled') : undefined;
    return songHelperEnabled(value, false);
  } catch {
    return false;
  }
}

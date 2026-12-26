import { randomUUID } from 'crypto';
import { getAdminBucket } from '@/lib/firebase/admin';

function downloadUrl(bucketName: string, objectPath: string, token: string): string {
  const encodedPath = encodeURIComponent(objectPath);
  return `https://firebasestorage.googleapis.com/v0/b/${bucketName}/o/${encodedPath}?alt=media&token=${token}`;
}

async function uploadObject(objectPath: string, buffer: Buffer, contentType: string): Promise<string> {
  const bucket = getAdminBucket();
  if (!bucket?.name) {
    throw new Error('Storage bucket is not configured.');
  }
  const token = randomUUID();
  await bucket.file(objectPath).save(buffer, {
    resumable: false,
    metadata: {
      contentType,
      cacheControl: 'public, max-age=31536000, immutable',
      metadata: { firebaseStorageDownloadTokens: token },
    },
  });
  return downloadUrl(bucket.name, objectPath, token);
}

export function podcastAudioObjectPath(episodeId: string): string {
  return `podcasts/${episodeId}/audio/episode.mp3`;
}

export function podcastCoverObjectPath(kind: 'series' | 'episode', id: string): string {
  return `podcasts/${kind}/${id}/cover/poster.png`;
}

export async function uploadPodcastAudio(episodeId: string, mp3: Buffer): Promise<string> {
  return uploadObject(podcastAudioObjectPath(episodeId), mp3, 'audio/mpeg');
}

export async function uploadPodcastCover(
  kind: 'series' | 'episode',
  id: string,
  png: Buffer
): Promise<string> {
  return uploadObject(podcastCoverObjectPath(kind, id), png, 'image/png');
}

export async function deletePodcastPrefix(prefix: string): Promise<void> {
  const bucket = getAdminBucket();
  if (!bucket) return;
  await bucket.deleteFiles({ prefix, force: true }).catch(() => undefined);
}

import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase/admin';
import { isMissingIndexError } from '@/lib/server/indexError';
import {
  PODCAST_DAILY_EPISODE_CAP,
  PODCAST_EPISODES_COLLECTION,
  PODCAST_QUOTA_COLLECTION,
  PODCAST_SERIES_COLLECTION,
  autoEpisodeTitle,
  cleanHostNames,
  clipText,
  isFormatForMode,
  isLengthPreset,
  isPodcastId,
  isSpeakerMode,
  PODCAST_SERIES_DESCRIPTION_MAX,
  PODCAST_SERIES_TITLE_MAX,
  PODCAST_TITLE_MAX,
  PODCAST_TOPIC_MAX,
  type LengthPreset,
  type PodcastEpisode,
  type PodcastFormat,
  type PodcastSeries,
  type SpeakerMode,
} from '@/lib/podcasts/model';
import { episodeFromDoc, publicEpisode, seriesFromDoc } from '@/lib/podcasts/present';
import { cleanVoiceIds, defaultVoiceIds } from '@/lib/podcasts/voices';
import { HttpError } from '@/lib/server/auth';

const DAY_MS = 24 * 60 * 60 * 1000;

export type SeriesWriteInput = {
  title?: unknown;
  description?: unknown;
  category?: unknown;
  defaultSpeakerMode?: unknown;
  defaultHostNames?: unknown;
  defaultVoiceIds?: unknown;
  isPublic?: unknown;
};

export type EpisodeGenerateInput = {
  seriesId?: unknown;
  series?: SeriesWriteInput;
  title?: unknown;
  topicPrompt?: unknown;
  speakerMode?: unknown;
  hostNames?: unknown;
  voiceIds?: unknown;
  format?: unknown;
  lengthPreset?: unknown;
  isPublic?: unknown;
};

async function creatorProfile(uid: string): Promise<{ creatorName: string | null; creatorHandle: string | null }> {
  const snap = await getAdminDb().collection('users').doc(uid).get();
  const data = snap.data() ?? {};
  const creatorName = typeof data.displayName === 'string' ? data.displayName : null;
  const handle = data.username ?? data.handle;
  const creatorHandle = typeof handle === 'string' ? handle : null;
  return { creatorName, creatorHandle };
}

export async function listPublicSeries(limit = 40): Promise<PodcastSeries[]> {
  try {
    const snap = await getAdminDb()
      .collection(PODCAST_SERIES_COLLECTION)
      .where('isPublic', '==', true)
      .orderBy('createdAt', 'desc')
      .limit(limit)
      .get();
    return snap.docs.map(doc => seriesFromDoc(doc.id, doc.data() as Record<string, unknown>));
  } catch (error) {
    if (isMissingIndexError(error)) return [];
    throw error;
  }
}

export async function listPublicReadyEpisodes(limit = 24): Promise<PodcastEpisode[]> {
  try {
    const snap = await getAdminDb()
      .collection(PODCAST_EPISODES_COLLECTION)
      .where('status', '==', 'ready')
      .where('isPublic', '==', true)
      .orderBy('createdAt', 'desc')
      .limit(limit)
      .get();
    return snap.docs.map(doc => episodeFromDoc(doc.id, doc.data() as Record<string, unknown>));
  } catch (error) {
    if (isMissingIndexError(error)) return [];
    throw error;
  }
}

export async function listSeriesEpisodes(
  seriesId: string,
  viewerId: string | null
): Promise<PodcastEpisode[]> {
  try {
    const snap = await getAdminDb()
      .collection(PODCAST_EPISODES_COLLECTION)
      .where('seriesId', '==', seriesId)
      .where('status', '==', 'ready')
      .orderBy('createdAt', 'desc')
      .limit(50)
      .get();
    return snap.docs
      .map(doc => episodeFromDoc(doc.id, doc.data() as Record<string, unknown>))
      .filter(episode => episode.isPublic || episode.createdBy === viewerId);
  } catch (error) {
    if (isMissingIndexError(error)) return [];
    throw error;
  }
}

export async function listOwnerSeries(uid: string): Promise<PodcastSeries[]> {
  try {
    const snap = await getAdminDb()
      .collection(PODCAST_SERIES_COLLECTION)
      .where('createdBy', '==', uid)
      .orderBy('createdAt', 'desc')
      .limit(50)
      .get();
    return snap.docs.map(doc => seriesFromDoc(doc.id, doc.data() as Record<string, unknown>));
  } catch (error) {
    if (isMissingIndexError(error)) return [];
    throw error;
  }
}

export async function listOwnerEpisodes(uid: string): Promise<PodcastEpisode[]> {
  try {
    const snap = await getAdminDb()
      .collection(PODCAST_EPISODES_COLLECTION)
      .where('createdBy', '==', uid)
      .orderBy('createdAt', 'desc')
      .limit(80)
      .get();
    return snap.docs.map(doc => episodeFromDoc(doc.id, doc.data() as Record<string, unknown>));
  } catch (error) {
    if (isMissingIndexError(error)) return [];
    throw error;
  }
}

export async function getSeries(seriesId: string): Promise<PodcastSeries | null> {
  if (!isPodcastId(seriesId)) return null;
  const snap = await getAdminDb().collection(PODCAST_SERIES_COLLECTION).doc(seriesId).get();
  if (!snap.exists) return null;
  return seriesFromDoc(snap.id, snap.data() as Record<string, unknown>);
}

export async function getEpisode(episodeId: string): Promise<PodcastEpisode | null> {
  if (!isPodcastId(episodeId)) return null;
  const snap = await getAdminDb().collection(PODCAST_EPISODES_COLLECTION).doc(episodeId).get();
  if (!snap.exists) return null;
  return episodeFromDoc(snap.id, snap.data() as Record<string, unknown>);
}

export function canReadSeries(series: PodcastSeries, viewerId: string | null): boolean {
  return series.isPublic || series.createdBy === viewerId;
}

export function canReadEpisode(episode: PodcastEpisode, viewerId: string | null): boolean {
  if (episode.createdBy === viewerId) return true;
  return episode.status === 'ready' && episode.isPublic;
}

function parseSeriesFields(input: SeriesWriteInput, fallbackMode: SpeakerMode = 'solo') {
  const title = clipText(input.title, PODCAST_SERIES_TITLE_MAX);
  if (title.length < 2) throw new HttpError(400, 'Series title must be at least 2 characters.');
  const description = clipText(input.description ?? '', PODCAST_SERIES_DESCRIPTION_MAX);
  const category = clipText(input.category ?? '', 40) || null;
  const defaultSpeakerMode = isSpeakerMode(input.defaultSpeakerMode)
    ? input.defaultSpeakerMode
    : fallbackMode;
  const defaultHostNames =
    cleanHostNames(defaultSpeakerMode, input.defaultHostNames) ??
    (defaultSpeakerMode === 'solo' ? ['Host'] : ['Host', 'Guest']);
  const defaultVoiceIdList =
    cleanVoiceIds(defaultSpeakerMode, input.defaultVoiceIds) ?? defaultVoiceIds(defaultSpeakerMode);
  const isPublic = input.isPublic === false ? false : true;
  return {
    title,
    description,
    category,
    defaultSpeakerMode,
    defaultHostNames,
    defaultVoiceIds: defaultVoiceIdList,
    isPublic,
  };
}

export async function createSeries(uid: string, input: SeriesWriteInput): Promise<PodcastSeries> {
  const fields = parseSeriesFields(input);
  const profile = await creatorProfile(uid);
  const ref = getAdminDb().collection(PODCAST_SERIES_COLLECTION).doc();
  const now = FieldValue.serverTimestamp();
  await ref.set({
    createdBy: uid,
    creatorName: profile.creatorName,
    creatorHandle: profile.creatorHandle,
    ...fields,
    coverUrl: null,
    episodeCount: 0,
    createdAt: now,
    updatedAt: now,
  });
  const created = await getSeries(ref.id);
  if (!created) throw new HttpError(500, 'Could not create series.');
  return created;
}

export async function updateSeries(
  uid: string,
  seriesId: string,
  input: SeriesWriteInput
): Promise<PodcastSeries> {
  const existing = await getSeries(seriesId);
  if (!existing || existing.createdBy !== uid) throw new HttpError(404, 'Series not found.');
  const fields = parseSeriesFields(
    {
      title: input.title ?? existing.title,
      description: input.description ?? existing.description,
      category: input.category ?? existing.category,
      defaultSpeakerMode: input.defaultSpeakerMode ?? existing.defaultSpeakerMode,
      defaultHostNames: input.defaultHostNames ?? existing.defaultHostNames,
      defaultVoiceIds: input.defaultVoiceIds ?? existing.defaultVoiceIds,
      isPublic: input.isPublic ?? existing.isPublic,
    },
    existing.defaultSpeakerMode
  );
  await getAdminDb()
    .collection(PODCAST_SERIES_COLLECTION)
    .doc(seriesId)
    .update({ ...fields, updatedAt: FieldValue.serverTimestamp() });
  const updated = await getSeries(seriesId);
  if (!updated) throw new HttpError(500, 'Could not update series.');
  return updated;
}

export async function deleteSeries(uid: string, seriesId: string): Promise<void> {
  const existing = await getSeries(seriesId);
  if (!existing || existing.createdBy !== uid) throw new HttpError(404, 'Series not found.');
  const episodes = await getAdminDb()
    .collection(PODCAST_EPISODES_COLLECTION)
    .where('seriesId', '==', seriesId)
    .where('createdBy', '==', uid)
    .get();
  const batch = getAdminDb().batch();
  episodes.docs.forEach(doc => batch.delete(doc.ref));
  batch.delete(getAdminDb().collection(PODCAST_SERIES_COLLECTION).doc(seriesId));
  await batch.commit();
}

async function assertGenerationCaps(uid: string): Promise<void> {
  const quotaRef = getAdminDb().collection(PODCAST_QUOTA_COLLECTION).doc(uid);
  const quotaSnap = await quotaRef.get();
  const generatingId = quotaSnap.get('generatingEpisodeId');
  if (typeof generatingId === 'string' && generatingId) {
    const current = await getEpisode(generatingId);
    if (current?.status === 'generating') {
      throw new HttpError(429, 'An episode is already generating. Wait for it to finish.');
    }
  }

  const since = new Date(Date.now() - DAY_MS);
  const recent = await getAdminDb()
    .collection(PODCAST_EPISODES_COLLECTION)
    .where('createdBy', '==', uid)
    .where('createdAt', '>=', since)
    .get();
  if (recent.size >= PODCAST_DAILY_EPISODE_CAP) {
    throw new HttpError(429, 'You can generate 2 episodes per day.');
  }
}

export async function createGeneratingEpisode(
  uid: string,
  input: EpisodeGenerateInput
): Promise<PodcastEpisode> {
  await assertGenerationCaps(uid);

  let series: PodcastSeries | null = null;
  if (typeof input.seriesId === 'string' && input.seriesId) {
    series = await getSeries(input.seriesId);
    if (!series || series.createdBy !== uid) throw new HttpError(404, 'Series not found.');
  } else if (input.series) {
    series = await createSeries(uid, input.series);
  }
  if (!series) throw new HttpError(400, 'Pick or create a podcast series.');

  const speakerMode = isSpeakerMode(input.speakerMode)
    ? input.speakerMode
    : series.defaultSpeakerMode;
  const hostNames =
    cleanHostNames(speakerMode, input.hostNames) ??
    cleanHostNames(speakerMode, series.defaultHostNames);
  const voiceIds =
    cleanVoiceIds(speakerMode, input.voiceIds) ??
    cleanVoiceIds(speakerMode, series.defaultVoiceIds) ??
    defaultVoiceIds(speakerMode);
  if (!hostNames) throw new HttpError(400, 'Add the host name' + (speakerMode === 'solo' ? '.' : 's.'));
  const topicPrompt = clipText(input.topicPrompt, PODCAST_TOPIC_MAX);
  if (topicPrompt.length < 3) throw new HttpError(400, 'Add a topic for this episode.');
  const format = isFormatForMode(speakerMode, input.format)
    ? input.format
    : speakerMode === 'solo'
      ? 'monologue'
      : 'banter';
  const lengthPreset: LengthPreset = isLengthPreset(input.lengthPreset) ? input.lengthPreset : '3min';
  const titleHint = clipText(input.title, PODCAST_TITLE_MAX);
  const title = titleHint || autoEpisodeTitle(topicPrompt, series.title);
  const isPublic = input.isPublic === false ? false : series.isPublic;

  const episodeNumber = (series.episodeCount || 0) + 1;
  const ref = getAdminDb().collection(PODCAST_EPISODES_COLLECTION).doc();
  const now = FieldValue.serverTimestamp();
  await ref.set({
    seriesId: series.id,
    seriesTitle: series.title,
    createdBy: uid,
    title,
    description: topicPrompt,
    topicPrompt,
    episodeNumber,
    speakerMode,
    hostNames,
    voiceIds,
    format: format as PodcastFormat,
    lengthPreset,
    durationSec: 0,
    scriptText: '',
    status: 'generating',
    errorMessage: null,
    audioUrl: null,
    coverUrl: series.coverUrl,
    isPublic,
    playCount: 0,
    createdAt: now,
    publishedAt: null,
  });
  await getAdminDb()
    .collection(PODCAST_QUOTA_COLLECTION)
    .doc(uid)
    .set(
      {
        generatingEpisodeId: ref.id,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

  const created = await getEpisode(ref.id);
  if (!created) throw new HttpError(500, 'Could not start episode.');
  return created;
}

export async function markEpisodeFailed(episodeId: string, uid: string, message: string): Promise<void> {
  await getAdminDb()
    .collection(PODCAST_EPISODES_COLLECTION)
    .doc(episodeId)
    .update({
      status: 'failed',
      errorMessage: message.slice(0, 280),
    });
  await getAdminDb()
    .collection(PODCAST_QUOTA_COLLECTION)
    .doc(uid)
    .set({ generatingEpisodeId: null, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
}

export async function markEpisodeReady(
  episode: PodcastEpisode,
  fields: {
    title: string;
    scriptText: string;
    audioUrl: string;
    coverUrl: string | null;
    durationSec: number;
  }
): Promise<void> {
  const db = getAdminDb();
  await db.collection(PODCAST_EPISODES_COLLECTION).doc(episode.id).update({
    title: fields.title,
    scriptText: fields.scriptText,
    audioUrl: fields.audioUrl,
    coverUrl: fields.coverUrl,
    durationSec: fields.durationSec,
    status: 'ready',
    errorMessage: null,
    publishedAt: FieldValue.serverTimestamp(),
  });
  await db
    .collection(PODCAST_SERIES_COLLECTION)
    .doc(episode.seriesId)
    .update({
      episodeCount: FieldValue.increment(1),
      updatedAt: FieldValue.serverTimestamp(),
      ...(fields.coverUrl ? { coverUrl: fields.coverUrl } : {}),
    });
  await db
    .collection(PODCAST_QUOTA_COLLECTION)
    .doc(episode.createdBy)
    .set({ generatingEpisodeId: null, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
}

export async function retryEpisode(uid: string, episodeId: string): Promise<PodcastEpisode> {
  const episode = await getEpisode(episodeId);
  if (!episode || episode.createdBy !== uid) throw new HttpError(404, 'Episode not found.');
  if (episode.status !== 'failed') throw new HttpError(400, 'Only a failed episode can retry.');
  await assertGenerationCaps(uid);
  await getAdminDb().collection(PODCAST_EPISODES_COLLECTION).doc(episodeId).update({
    status: 'generating',
    errorMessage: null,
  });
  await getAdminDb()
    .collection(PODCAST_QUOTA_COLLECTION)
    .doc(uid)
    .set({ generatingEpisodeId: episodeId, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  const next = await getEpisode(episodeId);
  if (!next) throw new HttpError(500, 'Could not retry episode.');
  return next;
}

export async function deleteEpisode(uid: string, episodeId: string): Promise<void> {
  const episode = await getEpisode(episodeId);
  if (!episode || episode.createdBy !== uid) throw new HttpError(404, 'Episode not found.');
  await getAdminDb().collection(PODCAST_EPISODES_COLLECTION).doc(episodeId).delete();
  if (episode.status === 'ready') {
    await getAdminDb()
      .collection(PODCAST_SERIES_COLLECTION)
      .doc(episode.seriesId)
      .update({
        episodeCount: FieldValue.increment(-1),
        updatedAt: FieldValue.serverTimestamp(),
      })
      .catch(() => undefined);
  }
}

export async function incrementEpisodePlay(episodeId: string): Promise<void> {
  const episode = await getEpisode(episodeId);
  if (!episode || episode.status !== 'ready') throw new HttpError(404, 'Episode not found.');
  await getAdminDb()
    .collection(PODCAST_EPISODES_COLLECTION)
    .doc(episodeId)
    .update({ playCount: FieldValue.increment(1) });
}

export { publicEpisode };

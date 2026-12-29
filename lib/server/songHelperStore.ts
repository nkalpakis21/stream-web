import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase/admin';
import { COLLECTIONS } from '@/lib/firebase/collections';
import type { SongProposal } from '@/lib/create/songRules';

export type SongHelperSession = {
  id: string;
  ownerId: string;
  artistId: string;
  currentVersionId: string | null;
  currentVersionNumber: number;
  sourceSongId: string | null;
  sourceSongTitle: string | null;
  createdAt: Timestamp;
  updatedAt: Timestamp;
};

export type SongHelperMessage = {
  id: string;
  sessionId: string;
  ownerId: string;
  role: 'user' | 'helper';
  text: string;
  versionId: string | null;
  createdAt: Timestamp;
};

export type SongHelperVersion = {
  id: string;
  sessionId: string;
  ownerId: string;
  number: number;
  prompt: string;
  style: string;
  lyrics: string;
  artistId: string | null;
  artistName: string | null;
  title: string | null;
  edited: boolean;
  shortened: boolean;
  used: boolean;
  createdAt: Timestamp;
};

function sessions() {
  return getAdminDb().collection(COLLECTIONS.songHelperSessions);
}

export async function getSongHelperSession(sessionId: string): Promise<SongHelperSession | null> {
  const snap = await sessions().doc(sessionId).get();
  if (!snap.exists) return null;
  return { id: snap.id, ...(snap.data() as Omit<SongHelperSession, 'id'>) };
}

export async function findOpenSongHelperSession(
  ownerId: string,
  artistId: string
): Promise<SongHelperSession | null> {
  const snap = await sessions()
    .where('ownerId', '==', ownerId)
    .where('artistId', '==', artistId)
    .orderBy('updatedAt', 'desc')
    .limit(1)
    .get();
  const doc = snap.docs[0];
  if (!doc) return null;
  return { id: doc.id, ...(doc.data() as Omit<SongHelperSession, 'id'>) };
}

export async function createSongHelperSession(input: {
  ownerId: string;
  artistId: string;
  sourceSongId?: string | null;
  sourceSongTitle?: string | null;
}): Promise<SongHelperSession> {
  const ref = sessions().doc();
  const now = Timestamp.now();
  const session: SongHelperSession = {
    id: ref.id,
    ownerId: input.ownerId,
    artistId: input.artistId,
    currentVersionId: null,
    currentVersionNumber: 0,
    sourceSongId: input.sourceSongId ?? null,
    sourceSongTitle: input.sourceSongTitle ?? null,
    createdAt: now,
    updatedAt: now,
  };
  await ref.set(session);
  return session;
}

export async function touchSongHelperSession(
  sessionId: string,
  patch: Partial<Pick<SongHelperSession, 'artistId' | 'currentVersionId' | 'currentVersionNumber'>>
): Promise<void> {
  await sessions().doc(sessionId).set(
    { ...patch, updatedAt: FieldValue.serverTimestamp() },
    { merge: true }
  );
}

export async function listSongHelperMessages(sessionId: string): Promise<SongHelperMessage[]> {
  const snap = await sessions().doc(sessionId).collection('messages').orderBy('createdAt', 'asc').get();
  return snap.docs.map(doc => ({ id: doc.id, ...(doc.data() as Omit<SongHelperMessage, 'id'>) }));
}

export async function addSongHelperMessage(
  sessionId: string,
  input: Omit<SongHelperMessage, 'id' | 'createdAt' | 'sessionId'>
): Promise<SongHelperMessage> {
  const ref = sessions().doc(sessionId).collection('messages').doc();
  const message: SongHelperMessage = {
    id: ref.id,
    sessionId,
    createdAt: Timestamp.now(),
    ...input,
  };
  await ref.set(message);
  return message;
}

export async function listSongHelperVersions(sessionId: string): Promise<SongHelperVersion[]> {
  const snap = await sessions().doc(sessionId).collection('versions').orderBy('number', 'asc').get();
  return snap.docs.map(doc => ({ id: doc.id, ...(doc.data() as Omit<SongHelperVersion, 'id'>) }));
}

export async function getSongHelperVersion(
  sessionId: string,
  versionId: string
): Promise<SongHelperVersion | null> {
  const snap = await sessions().doc(sessionId).collection('versions').doc(versionId).get();
  if (!snap.exists) return null;
  return { id: snap.id, ...(snap.data() as Omit<SongHelperVersion, 'id'>) };
}

export async function addSongHelperVersion(
  sessionId: string,
  input: {
    ownerId: string;
    proposal: SongProposal;
    edited?: boolean;
    shortened?: boolean;
  }
): Promise<SongHelperVersion> {
  const existing = await listSongHelperVersions(sessionId);
  const number = existing.length + 1;
  const ref = sessions().doc(sessionId).collection('versions').doc();
  const version: SongHelperVersion = {
    id: ref.id,
    sessionId,
    ownerId: input.ownerId,
    number,
    prompt: input.proposal.prompt,
    style: input.proposal.style,
    lyrics: input.proposal.lyrics,
    artistId: input.proposal.artistId,
    artistName: input.proposal.artistName,
    title: input.proposal.title,
    edited: input.edited === true,
    shortened: input.shortened === true,
    used: false,
    createdAt: Timestamp.now(),
  };
  await ref.set(version);
  await touchSongHelperSession(sessionId, {
    currentVersionId: version.id,
    currentVersionNumber: version.number,
    ...(version.artistId ? { artistId: version.artistId } : {}),
  });
  return version;
}

export async function markSongHelperVersionUsed(sessionId: string, versionId: string): Promise<void> {
  await sessions().doc(sessionId).collection('versions').doc(versionId).set({ used: true }, { merge: true });
}

export async function loadSongHelperBundle(sessionId: string): Promise<{
  session: SongHelperSession;
  messages: SongHelperMessage[];
  versions: SongHelperVersion[];
} | null> {
  const session = await getSongHelperSession(sessionId);
  if (!session) return null;
  const [messages, versions] = await Promise.all([
    listSongHelperMessages(sessionId),
    listSongHelperVersions(sessionId),
  ]);
  return { session, messages, versions };
}

export async function deleteSongHelperSessionsForOwner(ownerId: string): Promise<void> {
  const snap = await sessions().where('ownerId', '==', ownerId).get();
  for (const doc of snap.docs) {
    await getAdminDb().recursiveDelete(doc.ref);
  }
  await getAdminDb().collection(COLLECTIONS.songHelperQuota).doc(ownerId).delete().catch(() => undefined);
}

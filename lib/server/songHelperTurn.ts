import { NextRequest, NextResponse } from 'next/server';
import { errorResponse, HttpError, requireUser } from '@/lib/api/requireAuth';
import { getAdminDb } from '@/lib/firebase/admin';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { adminGetArtist } from '@/lib/server/artistsAdmin';
import { adminGetSong } from '@/lib/server/songsAdmin';
import { assertNoObjectionableContent, hasObjectionableContent } from '@/lib/server/objectionable';
import { recordFunnelEvent } from '@/lib/server/funnel';
import { platformFromRequest } from '@/lib/funnel/platform';
import { readSongHelperEnabled } from '@/lib/server/songHelperFlag';
import { reserveSongHelperMessage } from '@/lib/server/songHelperQuota';
import { callSongHelperModel, isSongHelperModelConfigured } from '@/lib/server/songHelperGrok';
import {
  addSongHelperMessage,
  addSongHelperVersion,
  createSongHelperSession,
  findOpenSongHelperSession,
  getSongHelperSession,
  getSongHelperVersion,
  listSongHelperMessages,
  listSongHelperVersions,
  loadSongHelperBundle,
  markSongHelperVersionUsed,
  touchSongHelperSession,
  type SongHelperSession,
  type SongHelperVersion,
} from '@/lib/server/songHelperStore';
import {
  SONG_HELPER_MESSAGE_MAX,
  SONG_HELPER_RECENT_MESSAGES,
  SONG_HELPER_REPLY_MAX,
  SONG_RULES_VERSION,
  fitLyrics,
  fitPromptAndStyle,
  fitTitle,
  renderArtistContext,
  renderSongRulesPrompt,
  shortenAtBoundary,
  songProposalSchema,
  type ArtistRuleContext,
  type SongProposal,
} from '@/lib/create/songRules';
import { resolveProposalArtist } from '@/lib/songHelper/artistPick';
import { SONG_HELPER_COPY } from '@/lib/songHelper/copy';
import type { AIArtistDocument } from '@/types/firestore';

export type SongHelperTurnDeps = {
  verifyToken?: (idToken: string) => Promise<{ uid: string }>;
};

let depsForTests: SongHelperTurnDeps | null = null;

export function setSongHelperTurnDepsForTests(deps: SongHelperTurnDeps | null): void {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Song helper test hooks are disabled in production');
  }
  depsForTests = deps;
}

function publicVersion(version: SongHelperVersion) {
  return {
    id: version.id,
    number: version.number,
    prompt: version.prompt,
    style: version.style,
    lyrics: version.lyrics,
    artistId: version.artistId,
    artistName: version.artistName,
    title: version.title,
    edited: version.edited,
    shortened: version.shortened,
    used: version.used,
  };
}

async function requireEnabled(): Promise<void> {
  if (!(await readSongHelperEnabled())) {
    throw new HttpError(404, 'Producer is off');
  }
}

async function ownedArtists(uid: string): Promise<ArtistRuleContext[]> {
  const snap = await getAdminDb()
    .collection(COLLECTIONS.artists)
    .where('ownerId', '==', uid)
    .limit(40)
    .get();
  return snap.docs
    .map(doc => doc.data() as AIArtistDocument)
    .filter(artist => !artist.deletedAt)
    .map(artist => ({
      id: artist.id,
      name: artist.name,
      moods: artist.styleDNA?.moods ?? [],
      vocalIdentity: artist.vocalIdentity ?? null,
      lore: artist.lore ?? null,
    }));
}

async function requireOwnedSession(uid: string, sessionId: string): Promise<SongHelperSession> {
  const session = await getSongHelperSession(sessionId);
  if (!session || session.ownerId !== uid) {
    throw new HttpError(404, 'Session not found');
  }
  return session;
}

function sanitizeProposal(
  raw: unknown,
  artists: readonly ArtistRuleContext[],
  fallbackArtistId: string,
  userText: string
): { proposal: SongProposal; shortened: boolean } | null {
  const parsed = songProposalSchema.safeParse(raw);
  if (!parsed.success) return null;
  const fitted = fitPromptAndStyle(parsed.data.prompt, parsed.data.style);
  const lyrics = fitLyrics(parsed.data.lyrics);
  const artist = resolveProposalArtist(
    artists,
    fallbackArtistId,
    { artistId: parsed.data.artistId, artistName: parsed.data.artistName },
    userText
  );
  const proposal: SongProposal = {
    prompt: fitted.prompt,
    style: fitted.style,
    lyrics: lyrics.lyrics,
    artistId: artist?.id ?? null,
    artistName: artist?.name ?? null,
    title: fitTitle(parsed.data.title),
  };
  if (!proposal.prompt.trim()) return null;
  if (hasObjectionableContent(proposal.prompt) || hasObjectionableContent(proposal.lyrics) || hasObjectionableContent(proposal.style)) {
    return null;
  }
  return {
    proposal,
    shortened: fitted.shortened || lyrics.shortened,
  };
}

function currentDraftText(version: SongHelperVersion | null): string {
  if (!version) return 'No current draft yet.';
  return [
    `Current draft version ${version.number}${version.edited ? ' (Edited)' : ''}:`,
    `artist: ${version.artistName ?? ''} (${version.artistId ?? ''})`,
    `title: ${version.title ?? ''}`,
    `prompt: ${version.prompt}`,
    `style: ${version.style}`,
    `lyrics: ${version.lyrics}`,
  ].join('\n');
}

export async function postSongHelperSession(request: NextRequest): Promise<NextResponse> {
  try {
    await requireEnabled();
    const uid = await requireUser(request, { verifyToken: depsForTests?.verifyToken });
    const body = (await request.json().catch(() => ({}))) as {
      artistId?: unknown;
      sessionId?: unknown;
      sourceSongId?: unknown;
    };
    const artistId = typeof body.artistId === 'string' ? body.artistId.trim() : '';
    if (!artistId) throw new HttpError(400, 'artistId is required');
    const artist = await adminGetArtist(artistId);
    if (!artist || artist.ownerId !== uid) throw new HttpError(403, 'Only the owner can open Producer');

    const requestedId = typeof body.sessionId === 'string' ? body.sessionId.trim() : '';
    let session = requestedId ? await getSongHelperSession(requestedId) : null;
    if (session && session.ownerId !== uid) throw new HttpError(404, 'Session not found');

    const sourceSongId = typeof body.sourceSongId === 'string' ? body.sourceSongId.trim() : '';
    let sourceSongTitle: string | null = null;
    if (sourceSongId) {
      const song = await adminGetSong(sourceSongId);
      if (!song || song.ownerId !== uid) throw new HttpError(404, 'Song not found');
      sourceSongTitle = song.title;
      if (!session && song.songHelperSessionId) {
        session = await getSongHelperSession(song.songHelperSessionId);
        if (session && session.ownerId !== uid) session = null;
      }
      if (session && song.songHelperVersionId) {
        const version = await getSongHelperVersion(session.id, song.songHelperVersionId);
        if (version) {
          await touchSongHelperSession(session.id, {
            currentVersionId: version.id,
            currentVersionNumber: version.number,
          });
          session = { ...session, currentVersionId: version.id, currentVersionNumber: version.number };
        }
      }
    }

    if (!session) {
      session = await findOpenSongHelperSession(uid, artistId);
    }
    if (!session) {
      session = await createSongHelperSession({
        ownerId: uid,
        artistId,
        sourceSongId: sourceSongId || null,
        sourceSongTitle,
      });
      if (sourceSongId) {
        const song = await adminGetSong(sourceSongId);
        if (song) {
          await addSongHelperVersion(session.id, {
            ownerId: uid,
            proposal: {
              prompt: song.createPrompt ?? '',
              style: '',
              lyrics: song.createLyrics ?? '',
              artistId: song.artistId,
              artistName: artist.name,
              title: song.title,
            },
          });
          session = (await getSongHelperSession(session.id)) ?? session;
        }
      }
    }

    const bundle = await loadSongHelperBundle(session.id);
    await recordFunnelEvent(uid, 'song_helper_opened', { artistId }, platformFromRequest(request));
    return NextResponse.json({
      session: bundle?.session ?? session,
      messages: bundle?.messages ?? [],
      versions: (bundle?.versions ?? []).map(publicVersion),
      rulesVersion: SONG_RULES_VERSION,
    });
  } catch (error) {
    if (error instanceof HttpError) return errorResponse(error);
    console.error('[song-helper] session', error);
    return NextResponse.json({ error: SONG_HELPER_COPY.error }, { status: 500 });
  }
}

export async function getSongHelperSessionRoute(request: NextRequest): Promise<NextResponse> {
  try {
    await requireEnabled();
    const uid = await requireUser(request, { verifyToken: depsForTests?.verifyToken });
    const sessionId = request.nextUrl.searchParams.get('sessionId')?.trim() ?? '';
    if (!sessionId) throw new HttpError(400, 'sessionId is required');
    await requireOwnedSession(uid, sessionId);
    const bundle = await loadSongHelperBundle(sessionId);
    return NextResponse.json({
      session: bundle?.session,
      messages: bundle?.messages ?? [],
      versions: (bundle?.versions ?? []).map(publicVersion),
    });
  } catch (error) {
    if (error instanceof HttpError) return errorResponse(error);
    return NextResponse.json({ error: SONG_HELPER_COPY.error }, { status: 500 });
  }
}

export async function postSongHelperTurn(request: NextRequest): Promise<NextResponse> {
  try {
    await requireEnabled();
    const uid = await requireUser(request, { verifyToken: depsForTests?.verifyToken });
    if (!isSongHelperModelConfigured()) {
      throw new HttpError(503, 'Producer is not configured.');
    }
    const body = (await request.json().catch(() => ({}))) as {
      sessionId?: unknown;
      message?: unknown;
      timeZoneOffsetMinutes?: unknown;
    };
    const sessionId = typeof body.sessionId === 'string' ? body.sessionId.trim() : '';
    const message = typeof body.message === 'string' ? body.message.trim() : '';
    if (!sessionId) throw new HttpError(400, 'sessionId is required');
    if (!message) throw new HttpError(400, 'message is required');
    if (message.length > SONG_HELPER_MESSAGE_MAX) {
      throw new HttpError(400, 'Keep the message shorter.');
    }
    assertNoObjectionableContent(message);

    const session = await requireOwnedSession(uid, sessionId);
    const offset =
      typeof body.timeZoneOffsetMinutes === 'number' && Number.isFinite(body.timeZoneOffsetMinutes)
        ? body.timeZoneOffsetMinutes
        : 0;
    const quota = await reserveSongHelperMessage(uid, offset);
    if (!quota.ok) {
      await recordFunnelEvent(uid, 'song_helper_cap_hit', {}, platformFromRequest(request));
      return NextResponse.json(
        { error: SONG_HELPER_COPY.dailyCap, capped: true },
        { status: 429 }
      );
    }

    await addSongHelperMessage(sessionId, {
      ownerId: uid,
      role: 'user',
      text: message,
      versionId: null,
    });
    await recordFunnelEvent(uid, 'song_helper_message_sent', {}, platformFromRequest(request));

    const artists = await ownedArtists(uid);
    const versions = await listSongHelperVersions(sessionId);
    const current =
      versions.find(version => version.id === session.currentVersionId) ?? versions[versions.length - 1] ?? null;
    const history = await listSongHelperMessages(sessionId);
    const recent = history.slice(-SONG_HELPER_RECENT_MESSAGES).map(item => ({
      role: item.role === 'user' ? ('user' as const) : ('assistant' as const),
      content: item.text,
    }));

    const system = [
      renderSongRulesPrompt(),
      'User artists:',
      renderArtistContext(artists),
      currentDraftText(current),
    ].join('\n\n');

    let turn;
    try {
      turn = await callSongHelperModel({ system, messages: recent, userText: message });
    } catch (error) {
      console.error('[song-helper] model', error);
      await addSongHelperMessage(sessionId, {
        ownerId: uid,
        role: 'helper',
        text: SONG_HELPER_COPY.error,
        versionId: null,
      });
      return NextResponse.json({ error: SONG_HELPER_COPY.error }, { status: 502 });
    }

    if (turn.switchToVersion) {
      const target = versions.find(version => version.number === turn.switchToVersion);
      if (target) {
        await touchSongHelperSession(sessionId, {
          currentVersionId: target.id,
          currentVersionNumber: target.number,
        });
        const reply = shortenAtBoundary(turn.reply || `Using version ${target.number}.`, SONG_HELPER_REPLY_MAX).text;
        await addSongHelperMessage(sessionId, {
          ownerId: uid,
          role: 'helper',
          text: reply,
          versionId: target.id,
        });
        const bundle = await loadSongHelperBundle(sessionId);
        return NextResponse.json({
          reply,
          proposal: null,
          session: bundle?.session,
          messages: bundle?.messages ?? [],
          versions: (bundle?.versions ?? []).map(publicVersion),
        });
      }
    }

    let reply = turn.reply.trim() || SONG_HELPER_COPY.error;
    if (turn.offTopic) reply = SONG_HELPER_COPY.offTopic;
    let version: SongHelperVersion | null = null;
    if (turn.proposal && !turn.offTopic) {
      const clean = sanitizeProposal(turn.proposal, artists, session.artistId, message);
      if (clean) {
        version = await addSongHelperVersion(sessionId, {
          ownerId: uid,
          proposal: clean.proposal,
          shortened: clean.shortened,
        });
        await recordFunnelEvent(uid, 'song_helper_version_proposed', {}, platformFromRequest(request));
      }
    }

    reply = shortenAtBoundary(reply, SONG_HELPER_REPLY_MAX).text;
    if (hasObjectionableContent(reply)) reply = SONG_HELPER_COPY.offTopic;
    await addSongHelperMessage(sessionId, {
      ownerId: uid,
      role: 'helper',
      text: reply,
      versionId: version?.id ?? null,
    });

    const bundle = await loadSongHelperBundle(sessionId);
    return NextResponse.json({
      reply,
      proposal: version ? publicVersion(version) : null,
      session: bundle?.session,
      messages: bundle?.messages ?? [],
      versions: (bundle?.versions ?? []).map(publicVersion),
      shortened: version?.shortened === true,
    });
  } catch (error) {
    if (error instanceof HttpError) return errorResponse(error);
    console.error('[song-helper] turn', error);
    return NextResponse.json({ error: SONG_HELPER_COPY.error }, { status: 500 });
  }
}

export async function postSongHelperUse(request: NextRequest): Promise<NextResponse> {
  try {
    await requireEnabled();
    const uid = await requireUser(request, { verifyToken: depsForTests?.verifyToken });
    const body = (await request.json().catch(() => ({}))) as {
      sessionId?: unknown;
      versionId?: unknown;
    };
    const sessionId = typeof body.sessionId === 'string' ? body.sessionId.trim() : '';
    const versionId = typeof body.versionId === 'string' ? body.versionId.trim() : '';
    if (!sessionId || !versionId) throw new HttpError(400, 'sessionId and versionId are required');
    await requireOwnedSession(uid, sessionId);
    const version = await getSongHelperVersion(sessionId, versionId);
    if (!version || version.ownerId !== uid) throw new HttpError(404, 'Version not found');
    await touchSongHelperSession(sessionId, {
      currentVersionId: version.id,
      currentVersionNumber: version.number,
      ...(version.artistId ? { artistId: version.artistId } : {}),
    });
    await markSongHelperVersionUsed(sessionId, versionId);
    await recordFunnelEvent(uid, 'song_helper_version_used', {}, platformFromRequest(request));
    const bundle = await loadSongHelperBundle(sessionId);
    return NextResponse.json({
      version: publicVersion({ ...version, used: true }),
      session: bundle?.session,
      versions: (bundle?.versions ?? []).map(publicVersion),
    });
  } catch (error) {
    if (error instanceof HttpError) return errorResponse(error);
    return NextResponse.json({ error: SONG_HELPER_COPY.error }, { status: 500 });
  }
}

export async function postSongHelperEdit(request: NextRequest): Promise<NextResponse> {
  try {
    await requireEnabled();
    const uid = await requireUser(request, { verifyToken: depsForTests?.verifyToken });
    const body = (await request.json().catch(() => ({}))) as {
      sessionId?: unknown;
      prompt?: unknown;
      style?: unknown;
      lyrics?: unknown;
      artistId?: unknown;
      title?: unknown;
    };
    const sessionId = typeof body.sessionId === 'string' ? body.sessionId.trim() : '';
    if (!sessionId) throw new HttpError(400, 'sessionId is required');
    const session = await requireOwnedSession(uid, sessionId);
    const artists = await ownedArtists(uid);
    const clean = sanitizeProposal(
      {
        prompt: typeof body.prompt === 'string' ? body.prompt : '',
        style: typeof body.style === 'string' ? body.style : '',
        lyrics: typeof body.lyrics === 'string' ? body.lyrics : '',
        artistId: typeof body.artistId === 'string' ? body.artistId : session.artistId,
        artistName: null,
        title: typeof body.title === 'string' ? body.title : null,
      },
      artists,
      session.artistId,
      ''
    );
    if (!clean) throw new HttpError(400, 'Could not save that draft.');
    const version = await addSongHelperVersion(sessionId, {
      ownerId: uid,
      proposal: clean.proposal,
      edited: true,
      shortened: clean.shortened,
    });
    const bundle = await loadSongHelperBundle(sessionId);
    return NextResponse.json({
      version: publicVersion(version),
      session: bundle?.session,
      versions: (bundle?.versions ?? []).map(publicVersion),
    });
  } catch (error) {
    if (error instanceof HttpError) return errorResponse(error);
    return NextResponse.json({ error: SONG_HELPER_COPY.error }, { status: 500 });
  }
}

export async function resolveSongHelperDraft(input: {
  ownerId: string;
  sessionId?: unknown;
  versionId?: unknown;
}): Promise<{ prompt: string; lyrics: string; title: string | null; artistId: string | null; sessionId: string; versionId: string } | null> {
  const sessionId = typeof input.sessionId === 'string' ? input.sessionId.trim() : '';
  if (!sessionId) return null;
  const session = await getSongHelperSession(sessionId);
  if (!session || session.ownerId !== input.ownerId) {
    throw new HttpError(403, 'Only the owner can generate from this draft');
  }
  const versionId =
    (typeof input.versionId === 'string' && input.versionId.trim()) || session.currentVersionId || '';
  if (!versionId) return null;
  const version = await getSongHelperVersion(sessionId, versionId);
  if (!version || version.ownerId !== input.ownerId) {
    throw new HttpError(404, 'Draft version not found');
  }
  const fitted = fitPromptAndStyle(version.prompt, version.style);
  const lyrics = fitLyrics(version.lyrics);
  return {
    prompt: fitted.style ? `${fitted.prompt} ${fitted.style}`.trim() : fitted.prompt,
    lyrics: lyrics.lyrics,
    title: version.title,
    artistId: version.artistId,
    sessionId,
    versionId: version.id,
  };
}

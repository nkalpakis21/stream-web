/**
 * Activity and DM copy shared by push, stored notice text, and the web dropdown.
 * A missing display name is "A Streamstar listener".
 */

export const LISTENER_NAME = 'A Streamstar listener';
export const COMMENT_BODY_MAX = 80;
export const DM_BODY_MAX = 100;

export function listenerName(name: string | null | undefined): string {
  const trimmed = typeof name === 'string' ? name.replace(/\s+/g, ' ').trim() : '';
  return trimmed || LISTENER_NAME;
}

/** Cut on a character limit and add … only when something was removed. */
export function clipNoticeText(text: string, max: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max)}…`;
}

export function followNoticeText(fanName: string | null | undefined, artistName: string | null | undefined): string {
  const artist = typeof artistName === 'string' ? artistName.replace(/\s+/g, ' ').trim() : '';
  return `${listenerName(fanName)} followed ${artist || 'an artist'}`;
}

export function likeNoticeText(input: {
  name: string | null | undefined;
  songTitle: string | null | undefined;
  actorCount: number;
}): string {
  const title = subjectTitle(input.songTitle, 'a song');
  const count = Number.isFinite(input.actorCount) && input.actorCount > 0 ? Math.floor(input.actorCount) : 1;
  if (count > 1) {
    const others = count - 1;
    const word = others === 1 ? 'other' : 'others';
    return `${listenerName(input.name)} and ${others} ${word} liked ${title}`;
  }
  return `${listenerName(input.name)} liked ${title}`;
}

export function commentNoticeText(
  name: string | null | undefined,
  subject: string | null | undefined
): string {
  return `${listenerName(name)} commented on ${subjectTitle(subject, 'a song')}`;
}

export function commentNoticeBody(content: string): string {
  return clipNoticeText(content, COMMENT_BODY_MAX);
}

export function dmPushTitle(name: string | null | undefined): string {
  return listenerName(name);
}

export function dmPushBody(content: string): string {
  return clipNoticeText(content, DM_BODY_MAX) || 'New message';
}

export function songReadyNoticeText(title: string | null | undefined): string {
  const clean = typeof title === 'string' ? title.replace(/\s+/g, ' ').trim().slice(0, 80) : '';
  return `${clean || 'Your song'} is ready`;
}

export type NoticeCopyInput = {
  type?: string;
  actorNames?: string[] | null;
  actorCount?: number | null;
  songTitle?: string | null;
  artistName?: string | null;
  songId?: string | null;
  artistId?: string | null;
  profileUid?: string | null;
  actorUids?: string[] | null;
  body?: string | null;
};

export function noticeTitle(notice: NoticeCopyInput): string {
  const name = notice.actorNames?.[0];
  if (notice.type === 'follow') return followNoticeText(name, notice.artistName);
  if (notice.type === 'like') {
    return likeNoticeText({
      name,
      songTitle: notice.songTitle,
      actorCount: notice.actorCount ?? 1,
    });
  }
  if (notice.type === 'comment') {
    return commentNoticeText(name, notice.songId ? notice.songTitle : notice.artistName || notice.songTitle);
  }
  return songReadyNoticeText(notice.songTitle);
}

/** Every notice has somewhere to open. Follow goes to the fan's profile. */
export function noticePath(notice: NoticeCopyInput): string {
  if (notice.type === 'follow') {
    const uid = notice.profileUid || notice.actorUids?.[0] || '';
    return `/users/${uid}`;
  }
  if (notice.songId) return `/songs/${notice.songId}`;
  if (notice.artistId) return `/artists/${notice.artistId}`;
  return '/';
}

function subjectTitle(value: string | null | undefined, fallback: string): string {
  const trimmed = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
  return trimmed || fallback;
}

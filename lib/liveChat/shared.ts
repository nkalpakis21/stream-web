/** Client-safe live chat helpers. Do not import server modules from this file. */

export const LIVE_CHAT_PER_MINUTE = 30;
export const LIVE_CHAT_WINDOW_MS = 60_000;
export const LIVE_CHAT_TEXT_MAX = 280;
export const LIVE_CHAT_HIDE_AT = 3;
export const LIVE_CHAT_VIEWER_FLOOR = 5;
export const LIVE_CHAT_PROD_PROJECT = 'stream-prod-864df';

export const LIVE_CHAT_SEND_ERROR = 'could_not_send';
export const LIVE_CHAT_FAIL_COPY = "Couldn't send. Tap to retry.";
export const LIVE_CHAT_EMPTY_COPY = 'Be the first to say something';

export const LIVE_CHAT_GENERIC_NAME = 'A Streamstar listener';

export type LiveChatMessage = {
  id: string;
  authorId: string;
  authorName: string;
  /** Profile display name snapshotted at send. Null when the profile has none. */
  senderName: string | null;
  /** Profile @handle snapshotted at send. Null when the profile has none. */
  senderHandle: string | null;
  authorPhotoUrl: string | null;
  text: string;
  createdAtMs: number;
  replyToId: string | null;
  replyToName: string | null;
  replyToText: string | null;
  likeCount: number;
  reportCount: number;
  hidden: boolean;
  removedReason: 'reports' | 'admin' | null;
};

export type LiveChatFailure = { ok: false; status: number; error: string };

export function liveChatEnabled(value: unknown, fallbackOn: boolean): boolean {
  if (value === false) return false;
  if (value === true) return true;
  return fallbackOn;
}

export function liveChatFallbackOn(env: {
  vercelEnv?: string;
  explicit?: string;
} = {}): boolean {
  const explicit = env.explicit ?? process.env.NEXT_PUBLIC_LIVE_CHAT_DEFAULT;
  if (explicit === 'false') return false;
  if (explicit === 'true') return true;
  const vercel = env.vercelEnv ?? process.env.VERCEL_ENV;
  return vercel !== 'production';
}

export function presenceAllowed(projectId: string | null | undefined): boolean {
  const id = projectId?.trim() ?? '';
  return id.length > 0 && id !== LIVE_CHAT_PROD_PROJECT;
}

export function visibleViewerCount(count: number): number | null {
  if (!Number.isFinite(count) || count < LIVE_CHAT_VIEWER_FLOOR) return null;
  return Math.floor(count);
}

export function liveChatInitials(name: string | null | undefined): string {
  const letters = (name ?? '').replace(/[^a-z]/gi, '');
  const two = letters.slice(0, 2).toUpperCase();
  return two || '?';
}

export function replyInsert(name: string | null | undefined): string {
  const clean = name?.trim() ?? '';
  if (!clean) return '';
  return `@${clean} `;
}

export function formatLiveChatTime(createdAtMs: number, now: number): string {
  const delta = Math.max(0, now - createdAtMs);
  const minutes = Math.floor(delta / 60_000);
  if (minutes < 1) return 'now';
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  return `${Math.floor(hours / 24)}d`;
}

export function pruneSendStamps(stamps: readonly number[], now: number): number[] {
  return stamps.filter(stamp => now - stamp < LIVE_CHAT_WINDOW_MS && stamp <= now + 5_000);
}

export function hiddenAuthorIds(blockedByMe: readonly string[], blockedMe: readonly string[]): string[] {
  const ids: string[] = [];
  for (const id of [...blockedByMe, ...blockedMe]) {
    if (typeof id === 'string' && id && !ids.includes(id)) ids.push(id);
  }
  return ids;
}

export function messageVisible(
  message: { authorId: string; hidden: boolean },
  hiddenAuthors: ReadonlySet<string>
): boolean {
  if (message.hidden) return false;
  return !hiddenAuthors.has(message.authorId);
}

export function cleanSenderField(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.replace(/\s+/g, ' ').trim();
  return trimmed || null;
}

export function formatLiveChatHandle(value: string | null): string | null {
  if (!value) return null;
  const bare = value.replace(/^@+/, '').trim();
  if (!bare) return null;
  return `@${bare}`;
}

/** Display name, then @handle, then the generic listener label. */
export function liveChatSenderLabel(input: {
  displayName?: string | null;
  handle?: string | null;
}): string {
  const name = cleanSenderField(input.displayName);
  if (name && name !== LIVE_CHAT_GENERIC_NAME && name !== 'Listener') return name;
  const handle = formatLiveChatHandle(cleanSenderField(input.handle));
  if (handle) return handle;
  return LIVE_CHAT_GENERIC_NAME;
}

export function isGenericLiveChatName(value: string | null | undefined): boolean {
  const name = cleanSenderField(value);
  return !name || name === LIVE_CHAT_GENERIC_NAME || name === 'Listener';
}

const LIVE_CHAT_AUTHOR_ID = /^[A-Za-z0-9_-]{1,128}$/;
export const LIVE_CHAT_AUTHOR_LOOKUP_CAP = 40;

/** Comma-separated author ids for the public live-chat name lookup. */
export function liveChatAuthorIds(raw: string | null | undefined): string[] {
  if (!raw) return [];
  const ids: string[] = [];
  for (const part of raw.split(',')) {
    const id = part.trim();
    if (!LIVE_CHAT_AUTHOR_ID.test(id) || ids.includes(id)) continue;
    ids.push(id);
    if (ids.length >= LIVE_CHAT_AUTHOR_LOOKUP_CAP) break;
  }
  return ids;
}

export function resolvedLiveChatName(
  message: { authorName?: string | null; senderName?: string | null; senderHandle?: string | null },
  profile?: { displayName?: string | null; handle?: string | null } | null
): string {
  const snapped = liveChatSenderLabel({
    displayName: message.senderName || (isGenericLiveChatName(message.authorName) ? null : message.authorName),
    handle: message.senderHandle,
  });
  if (!isGenericLiveChatName(snapped)) return snapped;
  if (profile) {
    return liveChatSenderLabel({ displayName: profile.displayName, handle: profile.handle });
  }
  return snapped;
}

export function rankTopSongs(plays: readonly { songId?: string | null }[], limit = 5): string[] {
  const counts = new Map<string, number>();
  for (const play of plays) {
    const id = play.songId?.trim();
    if (!id) continue;
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([id]) => id);
}

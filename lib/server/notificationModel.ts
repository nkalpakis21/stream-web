/**
 * Pure notification rules: like grouping, the 15-minute push cap,
 * preference defaults, badge totals, and push data keys.
 * Firestore I/O stays in the server modules that call these.
 */

export const LIKE_ACTOR_CAP = 3;
export const PUSH_CAP_MS = 15 * 60 * 1000;
export const DM_INBOX_CAP = 50;

export const ACTIVITY_TYPES = ['follow', 'like', 'comment', 'song_ready'] as const;
export type ActivityType = (typeof ACTIVITY_TYPES)[number];

export const PUSH_KINDS = ['dm', 'follow', 'like', 'comment', 'song_ready'] as const;
export type PushKind = (typeof PUSH_KINDS)[number];

export const PUSH_PREF_KEYS = ['dm', 'follow', 'like', 'comment', 'songReady'] as const;
export type PushPrefKey = (typeof PUSH_PREF_KEYS)[number];
export type PushPrefs = Record<PushPrefKey, boolean>;

export const NOTIFICATION_EVENTS = ['push_opt_in', 'push_open'] as const;
export type NotificationEventName = (typeof NOTIFICATION_EVENTS)[number];

const ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

export function isSafeId(value: unknown): value is string {
  return typeof value === 'string' && ID_PATTERN.test(value);
}

export function likeNoticeId(recipientUid: string, songId: string): string {
  return `like_${recipientUid}_${songId}`;
}

export function followNoticeId(followId: string): string {
  return `follow_${followId}`;
}

export function commentNoticeId(commentId: string): string {
  return `comment_${commentId}`;
}

export type BlockLists = {
  /** Uids the actor has blocked. */
  actorBlockedUids?: readonly string[] | null;
  /** Uids the recipient has blocked. */
  recipientBlockedUids?: readonly string[] | null;
};

/**
 * Skip a notice when the actor is the recipient, or when either person has
 * blocked the other. Block lists are optional so a caller that has not loaded
 * them yet still rejects self-notices.
 */
export function shouldNotify(
  actorUid: string,
  recipientUid: string,
  blocks?: BlockLists | null
): boolean {
  if (!actorUid || !recipientUid || actorUid === recipientUid) return false;
  if (!blocks) return true;
  if ((blocks.actorBlockedUids ?? []).includes(recipientUid)) return false;
  if ((blocks.recipientBlockedUids ?? []).includes(actorUid)) return false;
  return true;
}

export type LikeGroup = {
  read: boolean;
  /** Last LIKE_ACTOR_CAP actors, newest first. */
  actorUids: string[];
  actorNames: string[];
  /** Every actor in this unread group, used so a re-like does not raise the count. */
  countedActorUids: string[];
  actorCount: number;
  createdAtMs: number | null;
  deleted: boolean;
  /** True when this call added the actor to the count. */
  newlyCounted: boolean;
};

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((id): id is string => typeof id === 'string' && id.length > 0);
}

export function readLikeGroup(data: Record<string, unknown> | null | undefined): LikeGroup | null {
  if (!data) return null;
  const actorUids = stringList(data.actorUids);
  const actorNames = stringList(data.actorNames);
  const counted = stringList(data.countedActorUids);
  const rawCount = data.actorCount;
  const actorCount =
    typeof rawCount === 'number' && Number.isFinite(rawCount) && rawCount > 0
      ? Math.floor(rawCount)
      : counted.length || actorUids.length;
  return {
    read: data.read === true,
    actorUids,
    actorNames,
    countedActorUids: counted.length > 0 ? counted : actorUids,
    actorCount,
    createdAtMs: millisOf(data.createdAt),
    deleted: data.deletedAt != null,
    newlyCounted: false,
  };
}

/**
 * Display list stays at the last LIKE_ACTOR_CAP actors, newest first.
 * actorCount counts each person once per unread group. A re-like moves that
 * person to the front and does not raise the count. A read or deleted group
 * starts over.
 */
export function applyLikeActor(
  group: LikeGroup | null,
  actorUid: string,
  actorName: string
): LikeGroup {
  const fresh = !group || group.read || group.deleted;
  if (fresh) {
    return {
      read: false,
      actorUids: [actorUid],
      actorNames: [actorName],
      countedActorUids: [actorUid],
      actorCount: 1,
      createdAtMs: null,
      deleted: false,
      newlyCounted: true,
    };
  }
  const already = group.countedActorUids.includes(actorUid);
  const pairs = group.actorUids.map((id, index) => ({
    id,
    name: group.actorNames[index] || actorName,
  }));
  const rest = pairs.filter((pair) => pair.id !== actorUid);
  const visible = [{ id: actorUid, name: actorName }, ...rest].slice(0, LIKE_ACTOR_CAP);
  return {
    read: false,
    actorUids: visible.map((pair) => pair.id),
    actorNames: visible.map((pair) => pair.name),
    countedActorUids: already ? group.countedActorUids : [...group.countedActorUids, actorUid],
    actorCount: already ? group.actorCount : group.actorCount + 1,
    createdAtMs: group.createdAtMs,
    deleted: false,
    newlyCounted: !already,
  };
}

export function nextLikeFields(input: {
  id: string;
  recipientUid: string;
  songId: string;
  actorUid: string;
  actorName: string;
  current: Record<string, unknown> | null;
  nowMs: number;
  songTitle?: string;
  songCoverUrl?: string | null;
  artistId?: string;
  actorPhotoURL?: string | null;
}): { fields: Record<string, unknown>; createdAtMs: number; newlyCounted: boolean } {
  const group = applyLikeActor(readLikeGroup(input.current), input.actorUid, input.actorName);
  const createdAtMs = group.createdAtMs ?? input.nowMs;
  return {
    createdAtMs,
    newlyCounted: group.newlyCounted,
    fields: {
      id: input.id,
      userId: input.recipientUid,
      type: 'like',
      actorUids: group.actorUids,
      actorNames: group.actorNames,
      countedActorUids: group.countedActorUids,
      actorCount: group.actorCount,
      actorPhotoURL: input.actorPhotoURL ?? null,
      songId: input.songId,
      ...(input.songTitle ? { songTitle: input.songTitle } : {}),
      ...(input.songCoverUrl ? { songCoverUrl: input.songCoverUrl } : {}),
      ...(input.artistId ? { artistId: input.artistId } : {}),
      read: false,
      deletedAt: null,
    },
  };
}

export type CapField = 'follow' | 'like' | 'comment' | 'songReady';

export function pushCapField(kind: PushKind): CapField | null {
  if (kind === 'dm') return null;
  if (kind === 'song_ready') return 'songReady';
  return kind;
}

export function pushCapDecision(
  lastSentAtMs: number | null,
  nowMs: number,
  kind: PushKind
): { allow: boolean; nextSentAtMs: number | null } {
  if (kind === 'dm') return { allow: true, nextSentAtMs: null };
  if (lastSentAtMs == null || nowMs - lastSentAtMs >= PUSH_CAP_MS) {
    return { allow: true, nextSentAtMs: nowMs };
  }
  return { allow: false, nextSentAtMs: lastSentAtMs };
}

export type CapState = Partial<Record<CapField, number>>;

/** DMs do not write cap state. Other kinds are independent. */
export function nextPushCap(
  state: CapState,
  kind: PushKind,
  nowMs: number
): { allow: boolean; state: CapState } {
  const field = pushCapField(kind);
  if (!field) return { allow: true, state };
  const decision = pushCapDecision(state[field] ?? null, nowMs, kind);
  if (!decision.allow || decision.nextSentAtMs == null) return { allow: false, state };
  return { allow: true, state: { ...state, [field]: decision.nextSentAtMs } };
}

export function defaultPushPrefs(): PushPrefs {
  return { dm: true, follow: true, like: true, comment: true, songReady: true };
}

export function normalizePushPrefs(data: unknown): PushPrefs {
  const prefs = defaultPushPrefs();
  if (!data || typeof data !== 'object') return prefs;
  const record = data as Record<string, unknown>;
  for (const key of PUSH_PREF_KEYS) {
    if (typeof record[key] === 'boolean') prefs[key] = record[key];
  }
  return prefs;
}

export function prefsAllow(prefs: PushPrefs, kind: PushKind): boolean {
  if (kind === 'song_ready') return prefs.songReady;
  return prefs[kind];
}

export function badgeTotal(dms: number, activity: number): { dms: number; activity: number; total: number } {
  const safeDms = nonNegative(dms);
  const safeActivity = nonNegative(activity);
  return { dms: safeDms, activity: safeActivity, total: safeDms + safeActivity };
}

export type PushData = {
  type: PushKind;
  notificationId?: string;
  conversationId?: string;
  messageId?: string;
  songId?: string;
  artistId?: string;
  profileUid?: string;
  commentId?: string;
};

/** Deep-link fields only. song_ready also keeps artistId for the shipped iOS route. */
export function pushData(input: PushData): Record<string, string> {
  const data: Record<string, string> = { type: input.type };
  assign(data, 'notificationId', input.notificationId);
  assign(data, 'conversationId', input.conversationId);
  assign(data, 'messageId', input.messageId);
  assign(data, 'songId', input.songId);
  assign(data, 'profileUid', input.profileUid);
  assign(data, 'commentId', input.commentId);
  if (input.type === 'song_ready') assign(data, 'artistId', input.artistId);
  return data;
}

export function dmPushRecipients(input: {
  participants: readonly string[];
  senderUid: string;
  blockedSender: ReadonlySet<string>;
  dmDisabled: ReadonlySet<string>;
}): string[] {
  const recipients: string[] = [];
  for (const uid of input.participants) {
    if (!uid || uid === input.senderUid) continue;
    if (recipients.includes(uid)) continue;
    if (input.blockedSender.has(uid)) continue;
    if (input.dmDisabled.has(uid)) continue;
    recipients.push(uid);
  }
  return recipients;
}

export function isLatestDmUnread(
  message: { readBy?: unknown; deletedAt?: unknown } | null,
  uid: string
): boolean {
  if (!message || !uid) return false;
  if (message.deletedAt != null) return false;
  if (!Array.isArray(message.readBy)) return true;
  return !message.readBy.includes(uid);
}

export function millisOf(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (!value || typeof value !== 'object') return null;
  const candidate = value as { toMillis?: () => number };
  if (typeof candidate.toMillis !== 'function') return null;
  const ms = candidate.toMillis();
  return Number.isFinite(ms) ? ms : null;
}

function nonNegative(value: number): number {
  if (!Number.isFinite(value) || value < 0) return 0;
  return Math.floor(value);
}

function assign(target: Record<string, string>, key: string, value: string | undefined): void {
  if (typeof value === 'string' && value.length > 0) target[key] = value;
}

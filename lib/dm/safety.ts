/**
 * Direct-message report, block, and unread rules shared with iOS.
 *
 * Report reasons, order, and labels are `DM_REPORT_REASONS` in
 * nkalpakis21/stream `lib/dm/model.ts`. The thread copy is
 * `app/dm/[id].tsx`. Writes match `fileDmMessageReport` in `lib/dm/client.ts`
 * and the `dm_message` create rule (no note, `createdAt` is request time).
 */

import { REPORT_THANKS } from '@/lib/comments/visibility';

export { REPORT_THANKS };

/** Same seven reasons, order, and wording as the iOS DM sheet. */
export const DM_REPORT_REASONS = [
  { id: 'sexual', label: 'Sexual content' },
  { id: 'hate_harassment', label: 'Hate or harassment' },
  { id: 'violence_self_harm', label: 'Violence or self-harm' },
  { id: 'child_safety', label: 'Child safety' },
  { id: 'copyright_impersonation', label: 'Copyright or impersonation' },
  { id: 'spam_scam', label: 'Spam or scam' },
  { id: 'other', label: 'Something else' },
] as const;

export type DmReportReason = (typeof DM_REPORT_REASONS)[number]['id'];

export const DM_REPORT_TITLE = 'Report this message';
export const DM_REPORT_FAILED = "Couldn't send report. Try again.";
export const DM_REPORT_CANCEL = 'Cancel';
export const DM_REPORT_SUBMIT = 'Submit';

export const DM_BLOCK_TITLE = 'Block this person?';
export const DM_BLOCK_BODY = "You won't see this conversation, and new messages stop.";
export const DM_BLOCK_FAILED = "Couldn't block this person. Try again.";
export const DM_BLOCK_CONFIRM = 'Block';

/** Composer copy when either person has blocked the other. */
export const DM_CANT_MESSAGE = "You can't message this person.";
/** Thread copy when the viewer has blocked the other person. */
export const DM_CONVERSATION_UNAVAILABLE = 'This conversation is unavailable.';

export const DM_INBOX_LIMIT = 50;
export const DM_MESSAGE_PAGE = 50;
export const DM_REPORT_WRITE_TIMEOUT_MS = 10_000;
export const UNREAD_BADGE_CAP = 99;

const DM_REPORT_REASON_IDS = new Set<string>(DM_REPORT_REASONS.map(reason => reason.id));

export type DmReportInput = {
  reporterUid: string;
  reportedUserId: string;
  threadId: string;
  messageId: string;
  reason: DmReportReason;
};

/** Fixed key set the `dm_message` rule allows, minus `createdAt`. */
export function dmMessageReportFields(input: DmReportInput): Record<string, unknown> {
  return {
    reporterUid: input.reporterUid,
    targetType: 'dm_message',
    targetId: input.messageId,
    messageId: input.messageId,
    threadId: input.threadId,
    targetOwnerId: input.reportedUserId,
    reason: input.reason,
    status: 'open',
  };
}

export function dmMessageReportDocument(
  input: DmReportInput,
  createdAt: unknown
): Record<string, unknown> {
  return {
    ...dmMessageReportFields(input),
    createdAt,
  };
}

export function dmReportInputError(input: DmReportInput): string | null {
  if (!input.reporterUid || !input.reportedUserId || !input.threadId || !input.messageId) {
    return DM_REPORT_FAILED;
  }
  if (!DM_REPORT_REASON_IDS.has(input.reason)) return DM_REPORT_FAILED;
  return null;
}

/** Rejects when `work` does not settle. The message is the iOS report error. */
export function withTimeout<T>(
  work: Promise<T>,
  ms: number,
  message = DM_REPORT_FAILED
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    work.then(
      value => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}

export function isDmSendBlockedByRules(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const code = 'code' in error ? String((error as { code?: unknown }).code ?? '') : '';
  if (code === 'permission-denied' || code.endsWith('/permission-denied')) return true;
  const message = error instanceof Error ? error.message : '';
  return message.includes('Missing or insufficient permissions');
}

export type UnreadThread = {
  id: string;
  type: 'direct' | 'group';
  participants: string[];
  lastMessageAt: number | null;
};

export type UnreadMessage = {
  id: string;
  readBy: readonly string[];
  deletedAt: number | null;
};

function blockedSet(blockedUids: ReadonlySet<string> | readonly string[]): ReadonlySet<string> {
  return blockedUids instanceof Set ? blockedUids : new Set(blockedUids);
}

export function otherParticipant(participants: readonly string[], selfUid: string): string | null {
  return participants.find(id => id !== selfUid) ?? null;
}

export const DM_LISTENER_NAME = 'A Streamstar listener';

/** The artist label is for fans. The owner sees the other person. */
export function viewerOwnsArtist(ownerId: string | null | undefined, selfUid: string | null | undefined): boolean {
  return Boolean(ownerId && selfUid && ownerId === selfUid);
}

export function dmConversationFace(input: {
  selfUid: string;
  otherUid: string | null;
  artistId?: string | null;
  artistName?: string | null;
  artistPhoto?: string | null;
  artistOwnerId?: string | null;
  peerName?: string | null;
  peerPhoto?: string | null;
}): { title: string; photoURL: string | null; href: string | null } {
  const artistName = input.artistName?.trim() ?? '';
  const useArtist = Boolean(artistName) && !viewerOwnsArtist(input.artistOwnerId, input.selfUid);
  if (useArtist) {
    return {
      title: artistName,
      photoURL: input.artistPhoto ?? null,
      href: input.artistId ? `/artists/${input.artistId}` : null,
    };
  }
  const peerName = input.peerName?.trim() ?? '';
  return {
    title: peerName || DM_LISTENER_NAME,
    photoURL: input.peerPhoto ?? null,
    href: input.otherUid ? `/users/${input.otherUid}` : null,
  };
}

/**
 * Viewer block list only. A missing side is treated as blocked, matching iOS
 * `isDmBlocked`. The other person's list is not readable; rules deny the send.
 */
export function isDmBlocked(input: {
  selfUid: string | null | undefined;
  otherUid: string | null | undefined;
  blockedUids: ReadonlySet<string> | readonly string[];
}): boolean {
  if (!input.selfUid || !input.otherUid) return true;
  if (input.selfUid === input.otherUid) return true;
  return blockedSet(input.blockedUids).has(input.otherUid);
}

/**
 * Direct thread only. `rulesDenied` is a send the rules rejected, which is how
 * the client learns the other person blocked them.
 */
export function directPairBlocked(input: {
  selfUid: string | null | undefined;
  participants: readonly string[];
  blockedUids: ReadonlySet<string> | readonly string[];
  rulesDenied?: boolean;
}): boolean {
  if (input.participants.length !== 2) return false;
  if (input.rulesDenied) return true;
  const otherUid = input.selfUid ? otherParticipant(input.participants, input.selfUid) : null;
  if (!input.selfUid || !otherUid) return false;
  return blockedSet(input.blockedUids).has(otherUid);
}

export function isMessageUnread(message: UnreadMessage, uid: string): boolean {
  if (!uid) return false;
  if (message.deletedAt != null) return false;
  return !message.readBy.includes(uid);
}

export function isThreadUnread(messages: readonly UnreadMessage[], uid: string): boolean {
  return messages.some(message => isMessageUnread(message, uid));
}

export function isThreadHiddenByBlock(
  thread: Pick<UnreadThread, 'type' | 'participants'>,
  selfUid: string,
  blockedUids: ReadonlySet<string> | readonly string[]
): boolean {
  if (thread.type !== 'direct') return true;
  const otherUid = otherParticipant(thread.participants, selfUid);
  return isDmBlocked({ selfUid, otherUid, blockedUids });
}

export function hasInboxMessage(thread: Pick<UnreadThread, 'lastMessageAt'>): boolean {
  return thread.lastMessageAt != null;
}

export function isListedDirectThread(
  thread: Pick<UnreadThread, 'type' | 'participants' | 'lastMessageAt'>,
  selfUid: string,
  blockedUids: ReadonlySet<string> | readonly string[]
): boolean {
  return !isThreadHiddenByBlock(thread, selfUid, blockedUids) && hasInboxMessage(thread);
}

/** Inbox rows. Same predicate as the unread badge, in the given order. */
export function listedDirectThreads<T extends Pick<UnreadThread, 'type' | 'participants' | 'lastMessageAt'>>(
  threads: readonly T[],
  selfUid: string,
  blockedUids: ReadonlySet<string> | readonly string[]
): T[] {
  if (!selfUid) return [];
  return threads.filter(thread => isListedDirectThread(thread, selfUid, blockedUids));
}

/** Count of listed direct threads with an unread message. Same as iOS. */
export function unreadDirectThreadCount(
  threads: readonly Pick<UnreadThread, 'id' | 'type' | 'participants' | 'lastMessageAt'>[],
  selfUid: string,
  blockedUids: ReadonlySet<string> | readonly string[],
  unreadById: Readonly<Record<string, boolean>>
): number {
  return threads.filter(
    thread => isListedDirectThread(thread, selfUid, blockedUids) && unreadById[thread.id] === true
  ).length;
}

/** `99` stays `99`. Anything above the cap is `99+`. Zero is hidden. */
export function formatUnreadBadge(count: number): string | null {
  if (!Number.isFinite(count) || count < 1) return null;
  const whole = Math.floor(count);
  if (whole > UNREAD_BADGE_CAP) return '99+';
  return String(whole);
}

export function dmNavLabel(count: number): string {
  const badge = formatUnreadBadge(count);
  return badge ? `Chat, ${badge} unread` : 'Chat';
}

/**
 * Inbox tab dot. No count. Same rule as iOS `showInboxDot`:
 * unread DMs plus unread activity.
 */
export function showInboxDot(unreadThreads: number, unreadActivity: number): boolean {
  const threads = Number.isFinite(unreadThreads) && unreadThreads > 0 ? unreadThreads : 0;
  const activity = Number.isFinite(unreadActivity) && unreadActivity > 0 ? unreadActivity : 0;
  return threads + activity > 0;
}

/**
 * Chat nav dot. Listed unread direct threads only (`isListedDirectThread`).
 * Activity (likes, follows, comments) does not light it. Zero hides it.
 */
export function showChatNavDot(dmUnread: number): boolean {
  return Number.isFinite(dmUnread) && dmUnread > 0;
}

export const MESSAGES_LOAD_ERROR = "Couldn't load messages.";
export const MESSAGES_EMPTY = 'No messages yet';
export const MESSAGES_TRY_AGAIN = 'Try again';
export const DM_REPORT_SENDING = 'Sending…';

/** Unread rows say "Unread" in the accessible name. Read rows stay the title. */
export function chatRowLabel(displayName: string, unread: boolean): string {
  return unread ? `${displayName}, Unread` : displayName;
}
export function messageTapOpensMenu(input: { hoverFine: boolean; own: boolean }): boolean {
  return !input.own && !input.hoverFine;
}

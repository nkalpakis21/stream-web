import { hasObjectionableContent } from '@/lib/server/objectionable';
import { REPORT_REASONS, type ReportReason } from '@/lib/safety/reportPayload';
import {
  LIVE_CHAT_HIDE_AT,
  LIVE_CHAT_PER_MINUTE,
  LIVE_CHAT_SEND_ERROR,
  LIVE_CHAT_TEXT_MAX,
  pruneSendStamps,
  type LiveChatFailure,
  type LiveChatMessage,
} from '@/lib/liveChat/shared';

export {
  LIVE_CHAT_EMPTY_COPY,
  LIVE_CHAT_FAIL_COPY,
  LIVE_CHAT_HIDE_AT,
  LIVE_CHAT_PER_MINUTE,
  LIVE_CHAT_PROD_PROJECT,
  LIVE_CHAT_SEND_ERROR,
  LIVE_CHAT_TEXT_MAX,
  LIVE_CHAT_VIEWER_FLOOR,
  LIVE_CHAT_WINDOW_MS,
  formatLiveChatTime,
  hiddenAuthorIds,
  liveChatEnabled,
  liveChatFallbackOn,
  liveChatInitials,
  messageVisible,
  presenceAllowed,
  pruneSendStamps,
  rankTopSongs,
  replyInsert,
  visibleViewerCount,
} from '@/lib/liveChat/shared';
export type { LiveChatFailure, LiveChatMessage } from '@/lib/liveChat/shared';

const REASONS = new Set<string>(REPORT_REASONS.map(row => row.id));

export function decideSend(input: {
  text: string;
  now: number;
  stamps: readonly number[];
  reply: LiveChatMessage | null;
  replyRequested: boolean;
}):
  | {
      ok: true;
      text: string;
      stamps: number[];
      replyToId: string | null;
      replyToName: string | null;
      replyToText: string | null;
    }
  | LiveChatFailure {
  const text = input.text.replace(/\s+/g, ' ').trim();
  if (!text || text.length > LIVE_CHAT_TEXT_MAX) {
    return { ok: false, status: 400, error: LIVE_CHAT_SEND_ERROR };
  }
  if (hasObjectionableContent(text)) {
    return { ok: false, status: 400, error: 'objectionable_content' };
  }
  if (input.replyRequested && (!input.reply || input.reply.hidden)) {
    return { ok: false, status: 400, error: LIVE_CHAT_SEND_ERROR };
  }
  const fresh = pruneSendStamps(input.stamps, input.now);
  if (fresh.length >= LIVE_CHAT_PER_MINUTE) {
    return { ok: false, status: 429, error: LIVE_CHAT_SEND_ERROR };
  }
  return {
    ok: true,
    text,
    stamps: [...fresh, input.now],
    replyToId: input.reply?.id ?? null,
    replyToName: input.reply?.authorName ?? null,
    replyToText: input.reply?.text ?? null,
  };
}

export function isLiveChatReason(value: unknown): value is ReportReason {
  return typeof value === 'string' && REASONS.has(value);
}

export function decideReport(input: {
  authorId: string;
  reporterUid: string;
  reportCount: number;
  already: boolean;
  hidden: boolean;
  exists: boolean;
  reason: unknown;
}):
  | { ok: true; reportCount: number; hidden: boolean; duplicate: boolean }
  | LiveChatFailure {
  if (!input.exists || !input.authorId) {
    return { ok: false, status: 404, error: 'Not found' };
  }
  if (input.authorId === input.reporterUid) {
    return { ok: false, status: 400, error: LIVE_CHAT_SEND_ERROR };
  }
  if (!isLiveChatReason(input.reason)) {
    return { ok: false, status: 400, error: LIVE_CHAT_SEND_ERROR };
  }
  if (input.already || input.hidden) {
    return {
      ok: true,
      reportCount: input.reportCount,
      hidden: input.hidden || input.reportCount >= LIVE_CHAT_HIDE_AT,
      duplicate: true,
    };
  }
  const reportCount = input.reportCount + 1;
  return {
    ok: true,
    reportCount,
    hidden: reportCount >= LIVE_CHAT_HIDE_AT,
    duplicate: false,
  };
}

export function decideLike(input: {
  exists: boolean;
  hidden: boolean;
  likeCount: number;
  hasLike: boolean;
  liked: boolean;
}):
  | { ok: true; likeCount: number; liked: boolean; changed: boolean }
  | LiveChatFailure {
  if (!input.exists || input.hidden) {
    return { ok: false, status: 404, error: 'Not found' };
  }
  if (input.hasLike === input.liked) {
    return { ok: true, likeCount: Math.max(0, input.likeCount), liked: input.hasLike, changed: false };
  }
  const likeCount = Math.max(0, input.likeCount + (input.liked ? 1 : -1));
  return { ok: true, likeCount, liked: input.liked, changed: true };
}

export function decideRemove(input: { isAdmin: boolean; exists: boolean }): { ok: true } | LiveChatFailure {
  if (!input.isAdmin) return { ok: false, status: 404, error: 'Not found' };
  if (!input.exists) return { ok: false, status: 404, error: 'Not found' };
  return { ok: true };
}

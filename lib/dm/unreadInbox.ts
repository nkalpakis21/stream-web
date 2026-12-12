/**
 * Unread direct threads for the nav badge.
 * Same inbox window iOS uses: newest 50 conversations, newest 50 messages
 * each, direct threads that already have a message and are not hidden by
 * the viewer's block list.
 */

import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
  type Query,
  Timestamp,
} from 'firebase/firestore';
import { db } from '@/lib/firebase/config';
import { COLLECTIONS } from '@/lib/firebase/collections';
import {
  DM_INBOX_LIMIT,
  DM_MESSAGE_PAGE,
  isThreadUnread,
  type UnreadMessage,
  type UnreadThread,
} from '@/lib/dm/safety';

type InboxListener = (threads: UnreadThread[], unreadById: Record<string, boolean>) => void;

function isMissingIndex(error: unknown): boolean {
  const message = error instanceof Error ? error.message : '';
  const code = (error as { code?: string })?.code;
  return code === 'failed-precondition' || message.includes('index');
}

function millisOf(value: unknown): number | null {
  if (value == null) return null;
  if (value instanceof Timestamp) return value.toMillis();
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (value && typeof value === 'object' && 'toMillis' in value) {
    const toMillis = (value as { toMillis?: unknown }).toMillis;
    if (typeof toMillis === 'function') {
      const ms = toMillis.call(value);
      return typeof ms === 'number' && Number.isFinite(ms) ? ms : null;
    }
  }
  return null;
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const ids: string[] = [];
  for (const item of value) {
    if (typeof item === 'string' && item.length > 0 && !ids.includes(item)) ids.push(item);
  }
  return ids;
}

export function threadFromInboxFields(id: string, data: Record<string, unknown> | undefined): UnreadThread | null {
  if (!id || !data) return null;
  const type = data.type === 'direct' || data.type === 'group' ? data.type : null;
  if (!type) return null;
  const participants = stringList(data.participants);
  if (participants.length < 2) return null;
  return {
    id,
    type,
    participants,
    lastMessageAt: data.lastMessageAt == null ? null : millisOf(data.lastMessageAt),
  };
}

type TimedMessage = UnreadMessage & { createdAt: number };

function latestUnreadPage(messages: TimedMessage[]): TimedMessage[] {
  return [...messages]
    .sort((a, b) => {
      if (a.createdAt !== b.createdAt) return b.createdAt - a.createdAt;
      return a.id < b.id ? 1 : -1;
    })
    .slice(0, DM_MESSAGE_PAGE);
}

function recency(data: Record<string, unknown>): number {
  return millisOf(data.updatedAt) ?? millisOf(data.createdAt) ?? millisOf(data.lastMessageAt) ?? 0;
}

function watchQuery(
  primary: Query,
  fallback: Query,
  onValue: (rows: { id: string; data: () => Record<string, unknown> }[]) => void,
  onError: (error: unknown) => void
): () => void {
  let current: () => void = () => undefined;
  let fellBack = false;
  const listen = (source: Query, ordered: boolean) => {
    current = onSnapshot(
      source,
      snapshot => {
        onValue(snapshot.docs.map(row => ({ id: row.id, data: () => row.data() as Record<string, unknown> })));
      },
      error => {
        if (ordered && !fellBack && isMissingIndex(error)) {
          fellBack = true;
          current();
          listen(fallback, false);
          return;
        }
        onError(error);
      }
    );
  };
  listen(primary, true);
  return () => current();
}

export function subscribeUnreadInbox(uid: string, onChange: InboxListener, onError?: (error: unknown) => void): () => void {
  if (!uid) {
    onChange([], {});
    return () => undefined;
  }

  let threads: UnreadThread[] = [];
  const unreadById: Record<string, boolean> = {};
  const messageUnsubs = new Map<string, () => void>();
  let closed = false;

  const emit = () => {
    if (!closed) onChange(threads, { ...unreadById });
  };

  const report = (error: unknown) => {
    console.warn('[dm] unread', error);
    onError?.(error);
  };

  const syncMessages = (next: UnreadThread[]) => {
    const direct = next.filter(thread => thread.type === 'direct');
    const ids = new Set(direct.map(thread => thread.id));
    for (const [id, unsub] of messageUnsubs) {
      if (ids.has(id)) continue;
      unsub();
      messageUnsubs.delete(id);
      delete unreadById[id];
    }
    for (const thread of direct) {
      if (messageUnsubs.has(thread.id)) continue;
      const messages = collection(db, COLLECTIONS.messages);
      const unsub = watchQuery(
        query(
          messages,
          where('conversationId', '==', thread.id),
          where('deletedAt', '==', null),
          orderBy('createdAt', 'desc'),
          limit(DM_MESSAGE_PAGE)
        ),
        query(messages, where('conversationId', '==', thread.id), where('deletedAt', '==', null)),
        rows => {
          const parsed: TimedMessage[] = [];
          for (const row of rows) {
            const data = row.data();
            const readBy = stringList(data.readBy);
            parsed.push({
              id: row.id,
              readBy,
              deletedAt: data.deletedAt == null ? null : millisOf(data.deletedAt),
              createdAt: millisOf(data.createdAt) ?? 0,
            });
          }
          const page = latestUnreadPage(parsed);
          unreadById[thread.id] = isThreadUnread(page, uid);
          emit();
        },
        report
      );
      messageUnsubs.set(thread.id, unsub);
    }
  };

  const conversations = collection(db, COLLECTIONS.conversations);
  const unsubThreads = watchQuery(
    query(
      conversations,
      where('participants', 'array-contains', uid),
      orderBy('updatedAt', 'desc'),
      limit(DM_INBOX_LIMIT)
    ),
    query(conversations, where('participants', 'array-contains', uid)),
    rows => {
      const ordered = [...rows].sort((a, b) => recency(b.data()) - recency(a.data()));
      const parsed = ordered
        .map(row => threadFromInboxFields(row.id, row.data()))
        .filter((thread): thread is UnreadThread => thread != null)
        .slice(0, DM_INBOX_LIMIT);
      threads = parsed;
      syncMessages(parsed);
      emit();
    },
    report
  );

  return () => {
    closed = true;
    unsubThreads();
    for (const unsub of messageUnsubs.values()) unsub();
    messageUnsubs.clear();
  };
}

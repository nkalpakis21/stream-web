'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '@/components/providers/AuthProvider';
import { useBlocksOptional } from '@/components/providers/BlocksProvider';
import { authHref } from '@/lib/auth/returnTo';
import {
  LIVE_CHAT_PROD_PROJECT,
  isGenericLiveChatName,
  liveChatEnabled,
  liveChatFallbackOn,
  liveChatSenderLabel,
  messageVisible,
  presenceAllowed,
  replyInsert,
  resolvedLiveChatName,
} from '@/lib/liveChat/shared';
function reportChat(
  event: 'live_chat_opened' | 'live_chat_sent' | 'live_chat_send_failed' | 'live_chat_reported'
): void {
  void import('@/lib/analytics/reportFunnel')
    .then(mod => mod.reportLiveChatFunnel(event))
    .catch(() => undefined);
}

export type LiveChatRow = {
  id: string;
  authorId: string;
  authorName: string;
  senderName?: string | null;
  senderHandle?: string | null;
  authorPhotoUrl: string | null;
  text: string;
  createdAtMs: number;
  replyToName: string | null;
  replyToText: string | null;
  likeCount: number;
};

type ChatDoc = {
  authorId?: string;
  authorName?: string;
  senderName?: string | null;
  senderHandle?: string | null;
  authorPhotoUrl?: string | null;
  text?: string;
  createdAt?: { toMillis?: () => number };
  replyToName?: string | null;
  replyToText?: string | null;
  likeCount?: number;
  hidden?: boolean;
};

function rowFrom(id: string, data: ChatDoc): LiveChatRow {
  return {
    id,
    authorId: data.authorId ?? '',
    authorName: data.authorName || 'Listener',
    senderName: typeof data.senderName === 'string' ? data.senderName : null,
    senderHandle: typeof data.senderHandle === 'string' ? data.senderHandle : null,
    authorPhotoUrl: data.authorPhotoUrl ?? null,
    text: data.text ?? '',
    createdAtMs: data.createdAt?.toMillis?.() ?? Date.now(),
    replyToName: data.replyToName ?? null,
    replyToText: data.replyToText ?? null,
    likeCount: typeof data.likeCount === 'number' ? data.likeCount : 0,
  };
}

export function useLiveChat() {
  const { user } = useAuth();
  const blocks = useBlocksOptional();
  const signIn = useCallback(() => {
    if (typeof window === 'undefined') return;
    window.location.assign(authHref('/signin', window.location.pathname || '/'));
  }, []);
  const [enabled, setEnabled] = useState(() => liveChatFallbackOn());
  const [messages, setMessages] = useState<LiveChatRow[]>([]);
  const [profiles, setProfiles] = useState<Record<string, { displayName: string | null; handle: string | null }>>({});
  const [loading, setLoading] = useState(true);
  const [viewers, setViewers] = useState(0);
  const [hiddenAuthors, setHiddenAuthors] = useState<string[]>([]);
  const [liked, setLiked] = useState<Record<string, boolean>>({});
  const [admin, setAdmin] = useState(false);
  const [draft, setDraft] = useState('');
  const [reply, setReply] = useState<LiveChatRow | null>(null);
  const [failed, setFailed] = useState(false);
  const [sending, setSending] = useState(false);
  const [hearts, setHearts] = useState<number[]>([]);
  const fieldRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let stop = () => {};
    let cancelled = false;
    void import('firebase/firestore').then(async firestore => {
      const { db } = await import('@/lib/firebase/config');
      if (cancelled) return;
      stop = firestore.onSnapshot(
        firestore.doc(db, 'config', 'mobile'),
        snap => {
          const value = snap.exists() ? snap.get('liveChatEnabled') : undefined;
          setEnabled(liveChatEnabled(value, liveChatFallbackOn()));
        },
        () => setEnabled(liveChatFallbackOn())
      );
    });
    return () => {
      cancelled = true;
      stop();
    };
  }, []);

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return undefined;
    }
    let stop = () => {};
    let cancelled = false;
    setLoading(true);
    reportChat('live_chat_opened');
    void import('firebase/firestore').then(async firestore => {
      const { db } = await import('@/lib/firebase/config');
      if (cancelled) return;
      const messagesQuery = firestore.query(
        firestore.collection(db, 'liveChatMessages'),
        firestore.where('hidden', '==', false),
        firestore.orderBy('createdAt', 'desc'),
        firestore.limit(80)
      );
      stop = firestore.onSnapshot(
        messagesQuery,
        snap => {
          const next = snap.docs.map(item => rowFrom(item.id, item.data() as ChatDoc)).reverse();
          setMessages(next);
          setLoading(false);
        },
        () => {
          setMessages([]);
          setLoading(false);
        }
      );
    });
    return () => {
      cancelled = true;
      stop();
    };
  }, [enabled]);

  useEffect(() => {
    if (!enabled || !user) {
      setHiddenAuthors([]);
      setAdmin(false);
      return undefined;
    }
    let cancelled = false;
    void user.getIdToken().then(async token => {
      const response = await fetch('/api/chat/session', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok || cancelled) return;
      const body = (await response.json()) as {
        admin?: boolean;
        hiddenAuthorIds?: string[];
        likedIds?: string[];
      };
      if (cancelled) return;
      setAdmin(body.admin === true);
      setHiddenAuthors(body.hiddenAuthorIds ?? []);
      setLiked(current => {
        const next = { ...current };
        for (const id of body.likedIds ?? []) next[id] = true;
        return next;
      });
    }).catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [enabled, user]);

  useEffect(() => {
    const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? '';
    if (!enabled || !user || !presenceAllowed(projectId) || projectId === LIVE_CHAT_PROD_PROJECT) {
      setViewers(0);
      return undefined;
    }
    let stop = () => {};
    let cancelled = false;
    void import('firebase/database').then(async database => {
      const config = await import('@/lib/firebase/config');
      if (cancelled) return;
      try {
        const rtdb = database.getDatabase(
          config.default,
          `https://${projectId}-default-rtdb.firebaseio.com`
        );
        const mine = database.ref(rtdb, `liveChatPresence/${user.uid}`);
        void database.onDisconnect(mine).remove();
        await database.set(mine, { at: Date.now() });
        const room = database.ref(rtdb, 'liveChatPresence');
        const unlisten = database.onValue(room, snap => {
          const value = snap.val();
          setViewers(value && typeof value === 'object' ? Object.keys(value).length : 0);
        });
        stop = () => {
          unlisten();
          void database.remove(mine);
        };
      } catch {
        setViewers(0);
      }
    });
    return () => {
      cancelled = true;
      stop();
    };
  }, [enabled, user]);

  const hidden = useMemo(() => {
    const ids = new Set(hiddenAuthors);
    for (const id of blocks?.blockedUids ?? []) ids.add(id);
    return ids;
  }, [blocks?.blockedUids, hiddenAuthors]);

  const visible = useMemo(
    () =>
      messages
        .filter(message => messageVisible({ authorId: message.authorId, hidden: false }, hidden))
        .map(message => ({
          ...message,
          authorName: resolvedLiveChatName(message, profiles[message.authorId]),
        })),
    [hidden, messages, profiles]
  );

  useEffect(() => {
    const missing = [
      ...new Set(
        messages
          .filter(message => message.authorId && isGenericLiveChatName(resolvedLiveChatName(message)) && !profiles[message.authorId])
          .map(message => message.authorId)
      ),
    ].slice(0, 40);
    if (missing.length === 0) return undefined;
    let cancelled = false;
    void import('firebase/firestore').then(async firestore => {
      const { db } = await import('@/lib/firebase/config');
      if (cancelled) return;
      const found = await Promise.all(
        missing.map(async uid => {
          try {
            const snap = await firestore.getDoc(firestore.doc(db, 'users', uid));
            const data = snap.data() as { displayName?: unknown; username?: unknown; handle?: unknown } | undefined;
            const displayName = typeof data?.displayName === 'string' ? data.displayName : null;
            const rawHandle = typeof data?.username === 'string' ? data.username : data?.handle;
            const handle = typeof rawHandle === 'string' ? rawHandle : null;
            return [uid, { displayName, handle }] as const;
          } catch {
            return [uid, { displayName: null, handle: null }] as const;
          }
        })
      );
      const unresolved = found
        .filter(([, profile]) => isGenericLiveChatName(liveChatSenderLabel(profile)))
        .map(([uid]) => uid);
      if (unresolved.length > 0) {
        try {
          const response = await fetch(`/api/chat/authors?ids=${encodeURIComponent(unresolved.join(','))}`);
          if (response.ok) {
            const body = (await response.json()) as {
              authors?: Record<string, { displayName?: string | null; handle?: string | null }>;
            };
            for (let i = 0; i < found.length; i += 1) {
              const [uid, profile] = found[i];
              const face = body.authors?.[uid];
              if (!face) continue;
              found[i] = [
                uid,
                {
                  displayName: face.displayName || profile.displayName,
                  handle: face.handle || profile.handle,
                },
              ];
            }
          }
        } catch {
          // Keep the Firestore profile. A missing Auth name stays generic.
        }
      }
      if (cancelled) return;
      setProfiles(current => {
        const next = { ...current };
        for (const [uid, profile] of found) next[uid] = profile;
        return next;
      });
    });
    return () => {
      cancelled = true;
    };
  }, [messages, profiles]);

  const send = useCallback(async () => {
    const text = draft;
    if (!text.trim() || sending) return;
    if (!user) {
      signIn();
      return;
    }
    setSending(true);
    setFailed(false);
    try {
      const token = await user.getIdToken();
      const response = await fetch('/api/chat/send', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ text, replyToId: reply?.id ?? null }),
      });
      if (!response.ok) throw new Error('send');
      setDraft('');
      setReply(null);
      fieldRef.current?.focus();
      reportChat('live_chat_sent');
    } catch {
      setFailed(true);
      reportChat('live_chat_send_failed');
    } finally {
      setSending(false);
    }
  }, [draft, reply?.id, sending, signIn, user]);

  const like = useCallback(async (message: LiveChatRow) => {
    if (!user) {
      signIn();
      return;
    }
    const next = !liked[message.id];
    setLiked(current => ({ ...current, [message.id]: next }));
    setMessages(current =>
      current.map(row =>
        row.id === message.id
          ? { ...row, likeCount: Math.max(0, row.likeCount + (next ? 1 : -1)) }
          : row
      )
    );
    try {
      const token = await user.getIdToken();
      const response = await fetch('/api/chat/like', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ messageId: message.id, liked: next }),
      });
      if (!response.ok) throw new Error('like');
      const body = (await response.json()) as { likeCount?: number; liked?: boolean };
      setMessages(current =>
        current.map(row => (row.id === message.id ? { ...row, likeCount: body.likeCount ?? row.likeCount } : row))
      );
      setLiked(current => ({ ...current, [message.id]: body.liked === true }));
    } catch {
      setLiked(current => ({ ...current, [message.id]: !next }));
      setMessages(current =>
        current.map(row =>
          row.id === message.id
            ? { ...row, likeCount: Math.max(0, row.likeCount + (next ? -1 : 1)) }
            : row
        )
      );
    }
  }, [liked, signIn, user]);

  const report = useCallback(async (messageId: string, reason: string, note: string) => {
    if (!user) {
      signIn();
      return false;
    }
    const token = await user.getIdToken();
    const response = await fetch('/api/chat/report', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ messageId, reason, note }),
    });
    if (response.ok) reportChat('live_chat_reported');
    return response.ok;
  }, [signIn, user]);

  const remove = useCallback(async (messageId: string) => {
    if (!user || !admin) return;
    const token = await user.getIdToken();
    await fetch('/api/chat/remove', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ messageId }),
    });
  }, [admin, user]);

  const block = useCallback(async (authorId: string) => {
    if (!blocks) return false;
    await blocks.blockUser(authorId);
    return true;
  }, [blocks]);

  const beginReply = useCallback((message: LiveChatRow) => {
    const insert = replyInsert(message.authorName);
    setReply(message);
    setDraft(current => (current.startsWith(insert) ? current : `${insert}${current}`));
    fieldRef.current?.focus();
  }, []);

  const floatHeart = useCallback(() => {
    const id = Date.now() + Math.random();
    setHearts(current => [...current, id].slice(-8));
    window.setTimeout(() => {
      setHearts(current => current.filter(item => item !== id));
    }, 1700);
  }, []);

  return {
    enabled,
    visible,
    loading,
    viewers,
    liked,
    admin,
    draft,
    setDraft,
    reply,
    setReply,
    failed,
    sending,
    hearts,
    fieldRef,
    viewerId: user?.uid ?? null,
    send,
    like,
    report,
    remove,
    block,
    beginReply,
    floatHeart,
  };
}

export type LiveChatState = ReturnType<typeof useLiveChat>;

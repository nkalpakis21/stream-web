'use client';

import { useEffect, useState, useRef, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/components/providers/AuthProvider';
import { collection, query, where, orderBy, limit, onSnapshot, Timestamp } from 'firebase/firestore';
import { db } from '@/lib/firebase/config';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { getMessages, markAsRead } from '@/lib/services/messages';
import { getConversation } from '@/lib/services/conversations';
import { MessageComposer } from './MessageComposer';
import { ConversationHeader } from './ConversationHeader';
import { DmBlockedComposer, DmMessageMenuButton, DmSafetyDialog, type DmSafetyStep } from './DmSafetyDialog';
import { useBlocks } from '@/components/providers/BlocksProvider';
import { fileDmMessageReport } from '@/lib/dm/fileReport';
import {
  DM_BLOCK_FAILED,
  DM_REPORT_FAILED,
  MESSAGES_EMPTY,
  MESSAGES_LOAD_ERROR,
  MESSAGES_TRY_AGAIN,
  directPairBlocked,
  messageTapOpensMenu,
  DM_LISTENER_NAME,
  otherParticipant,
  type DmReportReason,
} from '@/lib/dm/safety';
import type { MessageDocument, ConversationDocument, UserDocument } from '@/types/firestore';
import { formatDistanceToNow } from 'date-fns';
import { useUsersData, useArtistsData } from '@/hooks/useUserDisplayName';
import { DmAvatar } from '@/components/chat/DmAvatar';
import { messageListNearBottom } from '@/lib/dm/chatLayout';
import type { AIArtistDocument } from '@/types/firestore';
import './dm-actions.css';

interface ChatViewProps {
  conversationId: string | null;
}

type DmDialog =
  | { step: 'menu' | 'report'; messageId: string; senderId: string }
  | { step: 'block'; senderId: string }
  | { step: 'thanks' };

// Serialized message for client
type SerializedMessageDocument = Omit<MessageDocument, 'createdAt'> & {
  createdAt: number;
};

export function ChatView({ conversationId }: ChatViewProps) {
  const { user } = useAuth();
  const router = useRouter();
  const { blockedUids, blockUser, blockedReady } = useBlocks();
  const [messages, setMessages] = useState<SerializedMessageDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [conversation, setConversation] = useState<ConversationDocument | null>(null);
  const [dialog, setDialog] = useState<DmDialog | null>(null);
  const [reason, setReason] = useState<DmReportReason | null>(null);
  const [safetyError, setSafetyError] = useState<string | null>(null);
  const [safetyBusy, setSafetyBusy] = useState(false);
  const [rulesDenied, setRulesDenied] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const messagesContainerRef = useRef<HTMLDivElement>(null);

  // Extract unique sender IDs from messages
  const uniqueSenderIds = useMemo(() => {
    const senderIds = messages.map(msg => msg.senderId);
    return Array.from(new Set(senderIds));
  }, [messages]);

  // Extract artist IDs from conversation
  const artistIds = useMemo(() => {
    if (!conversation) return [];
    if (conversation.artistIds && conversation.artistIds.length > 0) {
      return conversation.artistIds;
    }
    if (conversation.artistId) {
      return [conversation.artistId];
    }
    return [];
  }, [conversation]);

  // Fetch artist data for all artists in conversation
  const { artistsData } = useArtistsData(artistIds);

  // Create mapping from ownerId -> artist for quick lookup
  const ownerToArtistMap = useMemo(() => {
    const map = new Map<string, AIArtistDocument>();
    artistsData.forEach(artist => {
      if (artist.ownerId && !artist.deletedAt) {
        map.set(artist.ownerId, artist);
      }
    });
    return map;
  }, [artistsData]);

  // Fetch user data as fallback (for non-artist conversations or error states)
  const { usersData } = useUsersData(uniqueSenderIds);
  const [authors, setAuthors] = useState<
    Record<string, { displayName?: string | null; photoURL?: string | null }>
  >({});
  const authorKey = uniqueSenderIds.filter(id => id && id !== user?.uid).slice(0, 40).join(',');

  useEffect(() => {
    if (!authorKey) {
      setAuthors({});
      return;
    }
    let cancelled = false;
    void fetch(`/api/chat/authors?ids=${encodeURIComponent(authorKey)}`)
      .then(async response => (response.ok ? response.json() : { authors: {} }))
      .then((body: { authors?: Record<string, { displayName?: string | null; photoURL?: string | null }> }) => {
        if (!cancelled) setAuthors(body.authors ?? {});
      })
      .catch(() => {
        if (!cancelled) setAuthors({});
      });
    return () => {
      cancelled = true;
    };
  }, [authorKey]);

  // Fetch conversation to determine if it's a group chat
  useEffect(() => {
    if (!conversationId) {
      setConversation(null);
      return;
    }

    setRulesDenied(false);
    setDialog(null);
    getConversation(conversationId)
      .then(conv => {
        setConversation(conv);
      })
      .catch(error => {
        console.error('Failed to load conversation:', error);
      });
  }, [conversationId]);

  // Keep the latest message in view. New messages pin the list. A resize
  // (keyboard, frame) pins only if the list was already near the bottom.
  useEffect(() => {
    const list = messagesContainerRef.current;
    if (!list) return;

    let stick = true;
    let pinning = false;
    const remember = () => {
      if (pinning) return;
      stick = messageListNearBottom({
        scrollTop: list.scrollTop,
        scrollHeight: list.scrollHeight,
        clientHeight: list.clientHeight,
      });
    };
    const pin = () => {
      if (!stick) return;
      pinning = true;
      list.scrollTop = list.scrollHeight;
      pinning = false;
    };

    pin();
    list.addEventListener('scroll', remember, { passive: true });

    const onKeyboard = () => {
      stick = messageListNearBottom({
        scrollTop: list.scrollTop,
        scrollHeight: list.scrollHeight,
        clientHeight: list.clientHeight,
      });
      requestAnimationFrame(() => pin());
    };
    window.addEventListener('chat-keyboard-inset', onKeyboard);

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => pin());
      observer.observe(list);
      const frame = list.closest('.chat-thread-frame');
      if (frame) observer.observe(frame);
    }

    const styleObserver = new MutationObserver(() => pin());
    styleObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['style'],
    });

    return () => {
      list.removeEventListener('scroll', remember);
      window.removeEventListener('chat-keyboard-inset', onKeyboard);
      observer?.disconnect();
      styleObserver.disconnect();
    };
  }, [messages]);

  // Real-time updates for messages
  useEffect(() => {
    if (!conversationId || !user) {
      setMessages([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    let unsubscribe: (() => void) | undefined;

    const setupListener = (useFallback: boolean = false) => {
      try {
        let q;
        
        if (useFallback) {
          // Fallback query without orderBy (no composite index needed)
          q = query(
            collection(db, COLLECTIONS.messages),
            where('conversationId', '==', conversationId),
            where('deletedAt', '==', null),
            limit(50)
          );
        } else {
          // Primary query with orderBy (requires composite index)
          q = query(
            collection(db, COLLECTIONS.messages),
            where('conversationId', '==', conversationId),
            where('deletedAt', '==', null),
            orderBy('createdAt', 'desc'),
            limit(50)
          );
        }

        unsubscribe = onSnapshot(q, snapshot => {
          let newMessages = snapshot.docs.map(doc => {
            const data = doc.data() as MessageDocument;
            return {
              ...data,
              createdAt: data.createdAt instanceof Timestamp ? data.createdAt.toMillis() : data.createdAt,
            };
          });

          // If using fallback, sort in memory
          if (useFallback) {
            newMessages.sort((a, b) => b.createdAt - a.createdAt);
          }

          // Reverse to show oldest first
          newMessages.reverse();

          setMessages(newMessages);
          setLoading(false);
          setFailed(false);

          // Mark new messages as read
          const unreadMessageIds = newMessages
            .filter(msg => !msg.readBy.includes(user.uid))
            .map(msg => msg.id);
          
          if (unreadMessageIds.length > 0) {
            markAsRead(conversationId, user.uid, unreadMessageIds).catch(error => {
              console.error('Failed to mark messages as read:', error);
            });
          }
        }, (error) => {
          console.error('[ChatView] Real-time listener error:', error);
          
          // If index error and not already using fallback, retry with fallback
          if (!useFallback && (error?.code === 'failed-precondition' || error?.message?.includes('index'))) {
            console.warn('[ChatView] Composite index missing, using fallback query');
            // Clean up current listener before setting up fallback
            if (unsubscribe) {
              unsubscribe();
            }
            setupListener(true);
          } else {
            // Other errors - try initial load as last resort
            setLoading(false);
            getMessages(conversationId, 50, null)
              .then(result => {
                setMessages(
                  result.messages.map(msg => ({
                    ...msg,
                    createdAt: msg.createdAt.toMillis(),
                  }))
                );
              })
              .catch(err => {
                console.error('[ChatView] Failed to load messages:', err);
                setFailed(true);
              });
          }
        });
      } catch (error: any) {
        console.error('[ChatView] Failed to set up listener:', error);
        
        // If query construction fails due to missing index, use fallback
        if (!useFallback && (error?.code === 'failed-precondition' || error?.message?.includes('index'))) {
          setupListener(true);
        } else {
          setLoading(false);
          // Last resort: use API route
          getMessages(conversationId, 50, null)
            .then(result => {
              setMessages(
                result.messages.map(msg => ({
                  ...msg,
                  createdAt: msg.createdAt.toMillis(),
                }))
              );
            })
            .catch(err => {
              console.error('[ChatView] Failed to load messages:', err);
              setFailed(true);
            });
        }
      }
    };

    // Start with primary query (with orderBy)
    setupListener(false);

    return () => {
      if (unsubscribe) {
        unsubscribe();
      }
    };
  }, [attempt, conversationId, user]);

  const directParticipants = conversation?.type === 'direct' ? conversation.participants : [];
  const otherUid = user ? otherParticipant(directParticipants, user.uid) : null;
  const pairBlocked = directPairBlocked({
    selfUid: user?.uid,
    participants: directParticipants,
    blockedUids,
    rulesDenied,
  });

  const closeSafety = () => {
    if (safetyBusy) return;
    setDialog(null);
    setReason(null);
    setSafetyError(null);
  };

  const openMenu = (message: { id: string; senderId: string }) => {
    setSafetyError(null);
    setReason(null);
    setDialog({ step: 'menu', messageId: message.id, senderId: message.senderId });
  };

  const submitReport = () => {
    if (!user || !conversationId || !dialog || dialog.step !== 'report' || !reason || safetyBusy) return;
    const pending = dialog;
    setSafetyBusy(true);
    setSafetyError(null);
    void fileDmMessageReport({
      reporterUid: user.uid,
      reportedUserId: pending.senderId,
      threadId: conversationId,
      messageId: pending.messageId,
      reason,
    })
      .then(() => {
        setReason(null);
        setDialog({ step: 'thanks' });
      })
      .catch(() => {
        setSafetyError(DM_REPORT_FAILED);
      })
      .finally(() => {
        setSafetyBusy(false);
      });
  };

  const confirmBlock = () => {
    if (!dialog || dialog.step !== 'block' || safetyBusy) return;
    const targetUid = dialog.senderId;
    setSafetyBusy(true);
    setSafetyError(null);
    void blockUser(targetUid)
      .then(() => {
        setDialog(null);
        if (otherUid && otherUid === targetUid) {
          router.replace('/chat', { scroll: false });
        }
      })
      .catch(() => {
        setSafetyError(DM_BLOCK_FAILED);
      })
      .finally(() => {
        setSafetyBusy(false);
      });
  };

  if (!conversationId) {
    return (
      <div className="flex-1 flex items-center justify-center text-muted-foreground p-8">
        <div className="text-center">
          <p className="text-lg mb-2">Select a conversation</p>
          <p className="text-sm">Choose a conversation from the list to start chatting</p>
        </div>
      </div>
    );
  }

  if (loading && messages.length === 0 && !failed) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <div className="w-6 h-6 border-2 border-muted-foreground/30 border-t-accent rounded-full animate-spin" />
      </div>
    );
  }

  const openBlock = (uid: string) => {
    setSafetyError(null);
    setReason(null);
    setDialog({ step: 'block', senderId: uid });
  };

  if (failed && messages.length === 0) {
    return (
      <div className="flex h-full flex-col">
        <ConversationHeader conversationId={conversationId} onBlockUser={openBlock} />
        <div className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
          <p data-dm-load-error="" style={{ color: '#8B8896', fontSize: 16, lineHeight: '22px' }}>
            {MESSAGES_LOAD_ERROR}
          </p>
          <button
            type="button"
            data-dm-try-again=""
            className="rounded-xl px-4 font-semibold"
            style={{ minHeight: 44, background: '#E8E6F2', color: '#0A0A10' }}
            onClick={() => {
              setFailed(false);
              setLoading(true);
              setAttempt(current => current + 1);
            }}
          >
            {MESSAGES_TRY_AGAIN}
          </button>
        </div>
      </div>
    );
  }

  if (blockedReady && pairBlocked) {
    return (
      <div className="flex h-full flex-col">
        <ConversationHeader conversationId={conversationId} onBlockUser={openBlock} />
        <DmBlockedComposer />
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      <ConversationHeader conversationId={conversationId} onBlockUser={openBlock} />
      
      <div 
        ref={messagesContainerRef}
        data-dm-messages=""
        className="flex-1 overflow-y-auto p-4 space-y-4"
      >
        {messages.length === 0 ? (
          <p
            data-dm-empty=""
            className="py-8 text-center"
            style={{ color: '#8B8896', fontSize: 16, lineHeight: '22px' }}
          >
            {MESSAGES_EMPTY}
          </p>
        ) : null}
        {messages.map(message => {
          const isOwn = message.senderId === user?.uid;
          const isRead = message.readBy.includes(user?.uid || '');
          const isGroupChat = conversation?.type === 'group';
          
          // Get sender's artist (if conversation has artists)
          const senderArtist = ownerToArtistMap.get(message.senderId);
          const hasArtists = artistIds.length > 0;
          
          // Get sender display name - prefer artist name, fallback to user name
          const author = authors[message.senderId];
          const senderUser = usersData.get(message.senderId);
          const peerName = author?.displayName?.trim() || senderUser?.displayName?.trim() || DM_LISTENER_NAME;
          const viewerOwnsSenderArtist = Boolean(
            user && senderArtist && senderArtist.ownerId === user.uid
          );
          let senderName: string;
          if (isOwn) {
            senderName = 'You';
          } else if (senderArtist && !viewerOwnsSenderArtist) {
            senderName = senderArtist.name;
          } else {
            senderName = peerName;
          }

          const getSenderAvatar = () => {
            if (isOwn) return null;
            if (senderArtist && !viewerOwnsSenderArtist) return <DmAvatar name={senderArtist.name} />;
            return (
              <DmAvatar
                name={senderName}
                photoURL={author?.photoURL || senderUser?.photoURL || null}
              />
            );
          };

          const senderAvatar = getSenderAvatar();

          return (
            <div
              key={message.id}
              className={`dm-message flex ${isOwn ? 'justify-end' : 'justify-start'} ${isGroupChat ? 'items-start' : 'items-end'} gap-2`}
              data-dm-message={message.id}
              data-actions-open={dialog && 'messageId' in dialog && dialog.messageId === message.id ? 'true' : undefined}
              onClick={event => {
                const target = event.target;
                if (target instanceof Element && target.closest('[data-dm-menu]')) return;
                if (conversation?.type !== 'direct') return;
                const hoverFine =
                  typeof window !== 'undefined' &&
                  typeof window.matchMedia === 'function' &&
                  window.matchMedia('(hover: hover) and (pointer: fine)').matches;
                if (!messageTapOpensMenu({ hoverFine, own: isOwn })) return;
                openMenu(message);
              }}
            >
              {!isOwn && (isGroupChat || hasArtists) && senderAvatar && (
                <div className="flex-shrink-0 mt-1">
                  {senderAvatar}
                </div>
              )}
              <div className={`flex flex-col ${isOwn ? 'items-end' : 'items-start'} max-w-[70%]`}>
                {(isGroupChat || hasArtists || !isOwn) && (
                  <span className={`text-xs opacity-70 mb-1 ${isOwn ? 'text-right' : 'text-left'}`}>
                    {senderName}
                  </span>
                )}
                <div
                  className={`rounded-xl px-4 py-2 ${
                    isOwn
                      ? 'bg-accent text-accent-foreground'
                      : 'bg-muted text-foreground'
                  }`}
                >
                  <p className="text-sm whitespace-pre-wrap break-words">{message.content}</p>
                  <div className="flex items-center justify-end gap-2 mt-1">
                    <span className="text-xs opacity-70">
                      {formatDistanceToNow(new Date(message.createdAt), { addSuffix: true })}
                    </span>
                    {isOwn && (
                      <span className="text-xs opacity-70">
                        {isRead ? '✓✓' : '✓'}
                      </span>
                    )}
                  </div>
                </div>
              </div>
              {!isOwn && conversation?.type === 'direct' ? (
                <DmMessageMenuButton
                  open={dialog?.step === 'menu' && 'messageId' in dialog && dialog.messageId === message.id}
                  onPress={() => openMenu(message)}
                />
              ) : null}
            </div>
          );
        })}
      </div>

      {blockedReady ? (
        <MessageComposer
          conversationId={conversationId}
          onPairBlocked={() => {
            if (otherUid && blockedUids.has(otherUid)) return;
            setRulesDenied(true);
          }}
        />
      ) : null}
      {dialog ? (
        <DmSafetyDialog
          step={dialog.step as DmSafetyStep}
          reason={reason}
          error={safetyError}
          busy={safetyBusy}
          onDismiss={closeSafety}
          onReport={() => {
            if (dialog.step !== 'menu') return;
            setSafetyError(null);
            setDialog({ step: 'report', messageId: dialog.messageId, senderId: dialog.senderId });
          }}
          onAskBlock={() => {
            if (dialog.step !== 'menu') return;
            setSafetyError(null);
            setDialog({ step: 'block', senderId: dialog.senderId });
          }}
          onConfirmBlock={confirmBlock}
          onSelectReason={setReason}
          onSubmitReport={submitReport}
        />
      ) : null}
    </div>
  );
}

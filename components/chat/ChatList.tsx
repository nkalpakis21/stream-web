'use client';

import { useEffect, useState, useMemo } from 'react';
import { useAuth } from '@/components/providers/AuthProvider';
import { useBlocks } from '@/components/providers/BlocksProvider';
import { listedDirectThreads, chatRowLabel, dmConversationFace, otherParticipant } from '@/lib/dm/safety';
import { useUnreadThreadIds } from '@/hooks/useUnreadDmCount';
import { InboxUnreadDot } from '@/components/navigation/InboxUnreadDot';
import { collection, query, where, orderBy, onSnapshot, Timestamp } from 'firebase/firestore';
import { db } from '@/lib/firebase/config';
import { COLLECTIONS } from '@/lib/firebase/collections';
import { getUserConversations } from '@/lib/services/conversations';
import { useUsersDisplayNames } from '@/hooks/useUserDisplayName';
import { fetchArtistCardDisplays } from '@/lib/artists/fetchCardDisplay';
import type { ArtistCardDisplay } from '@/lib/artists/cardDisplay';
import { DmAvatar } from '@/components/chat/DmAvatar';
import type { ConversationDocument } from '@/types/firestore';
import { formatDistanceToNow } from 'date-fns';
import { MessageCircle, Plus } from 'lucide-react';

interface ChatListProps {
  selectedConversationId: string | null;
  onSelectConversation: (conversationId: string) => void;
  onNewChat: () => void;
}

// Serialized conversation for client
type SerializedConversationDocument = Omit<ConversationDocument, 'createdAt' | 'updatedAt' | 'lastMessageAt'> & {
  createdAt: number;
  updatedAt: number;
  lastMessageAt: number | null;
};

export function ChatList({ selectedConversationId, onSelectConversation, onNewChat }: ChatListProps) {
  const { user } = useAuth();
  const { blockedUids } = useBlocks();
  const unreadIds = useUnreadThreadIds();
  const [conversations, setConversations] = useState<SerializedConversationDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [artists, setArtists] = useState<Map<string, ArtistCardDisplay>>(new Map());

  const listed = useMemo(
    () => listedDirectThreads(conversations, user?.uid ?? '', blockedUids),
    [blockedUids, conversations, user]
  );

  // Get all artist IDs from conversations
  const artistIds = useMemo(() => {
    return listed
      .filter(conv => conv.artistId)
      .map(conv => conv.artistId!)
      .filter((id, index, self) => self.indexOf(id) === index); // Unique
  }, [listed]);

  // Fetch artists for conversations
  useEffect(() => {
    if (artistIds.length === 0) {
      setArtists(new Map());
      return;
    }

    const fetchArtists = async () => {
      try {
        const displays = await fetchArtistCardDisplays(artistIds);
        setArtists(displays);
      } catch (error) {
        console.error('Failed to fetch artists:', error);
      }
    };

    fetchArtists();
  }, [artistIds]);

  // Get all participant IDs from direct conversations without artistId for fallback
  const directConversationParticipantIds = useMemo(() => {
    return listed
      .filter(conv => conv.type === 'direct' && !conv.artistId)
      .flatMap(conv => conv.participants.filter(id => id !== user?.uid));
  }, [listed, user]);

  const { displayNames } = useUsersDisplayNames(directConversationParticipantIds);

  const peerIds = useMemo(() => {
    if (!user) return [];
    const ids = new Set<string>();
    for (const conv of listed) {
      if (conv.type !== 'direct') continue;
      const other = otherParticipant(conv.participants, user.uid);
      if (other) ids.add(other);
    }
    return [...ids].slice(0, 40);
  }, [listed, user]);
  const peerKey = peerIds.join(',');
  const [authors, setAuthors] = useState<
    Record<string, { displayName?: string | null; photoURL?: string | null }>
  >({});

  useEffect(() => {
    if (!peerKey) {
      setAuthors({});
      return;
    }
    let cancelled = false;
    void fetch(`/api/chat/authors?ids=${encodeURIComponent(peerKey)}`)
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
  }, [peerKey]);

  // Load initial conversations
  useEffect(() => {
    if (!user) {
      setConversations([]);
      setLoading(false);
      return;
    }

    const loadConversations = async () => {
      try {
        const convos = await getUserConversations(user.uid);
        setConversations(
          convos.map(conv => ({
            ...conv,
            createdAt: conv.createdAt.toMillis(),
            updatedAt: conv.updatedAt.toMillis(),
            lastMessageAt: conv.lastMessageAt ? conv.lastMessageAt.toMillis() : null,
          }))
        );
      } catch (error) {
        console.error('Failed to load conversations:', error);
      } finally {
        setLoading(false);
      }
    };

    loadConversations();
  }, [user]);

  // Real-time updates for conversations
  useEffect(() => {
    if (!user) return;

    try {
      const q = query(
        collection(db, COLLECTIONS.conversations),
        where('participants', 'array-contains', user.uid),
        orderBy('updatedAt', 'desc')
      );

      const unsubscribe = onSnapshot(q, snapshot => {
        const updated = snapshot.docs.map(doc => {
          const data = doc.data() as ConversationDocument;
          return {
            ...data,
            createdAt: data.createdAt instanceof Timestamp ? data.createdAt.toMillis() : data.createdAt,
            updatedAt: data.updatedAt instanceof Timestamp ? data.updatedAt.toMillis() : data.updatedAt,
            lastMessageAt: data.lastMessageAt instanceof Timestamp ? data.lastMessageAt.toMillis() : (data.lastMessageAt ? (data.lastMessageAt as any).toMillis() : null),
          };
        });
        setConversations(updated);
        setLoading(false);
      }, (error) => {
        console.error('[ChatList] Real-time listener error:', error);
        setLoading(false);
      });

      return unsubscribe;
    } catch (error: any) {
      // Fallback if index doesn't exist
      if (error?.code === 'failed-precondition' || error?.message?.includes('index')) {
        console.warn('[ChatList] Index missing, using initial load only');
        setLoading(false);
      }
    }
  }, [user]);

  if (!user) {
    return (
      <div className="p-4 text-center text-muted-foreground">
        Please sign in to view conversations
      </div>
    );
  }

  if (loading) {
    return (
      <div className="p-4 text-center">
        <div className="w-6 h-6 border-2 border-muted-foreground/30 border-t-accent rounded-full animate-spin mx-auto" />
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      <div className="p-4 border-b border-border flex items-center justify-between">
        <h2 className="text-lg font-semibold">Conversations</h2>
        <button
          onClick={onNewChat}
          className="p-2 rounded-xl bg-accent-cta text-accent-ink hover:bg-accent-cta/90 transition-colors"
          aria-label="New chat"
        >
          <Plus className="w-5 h-5" />
        </button>
      </div>
      
      {listed.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-muted-foreground">
          <MessageCircle className="w-12 h-12 mx-auto mb-4 opacity-50" />
          <p className="mb-4">No conversations yet</p>
          <button
            onClick={onNewChat}
            className="px-4 py-2 rounded-xl bg-accent-cta text-accent-ink hover:bg-accent-cta/90 transition-colors flex items-center gap-2"
          >
            <Plus className="w-4 h-4" />
            <span>Start a new chat</span>
          </button>
        </div>
      ) : (
      <div className="flex-1 overflow-y-auto">
        {listed.map(conv => {
          const other = user ? otherParticipant(conv.participants, user.uid) : null;
          const artist = conv.artistId ? artists.get(conv.artistId) : undefined;
          const author = other ? authors[other] : undefined;
          const face =
            conv.type === 'direct' && user
              ? dmConversationFace({
                  selfUid: user.uid,
                  otherUid: other,
                  artistId: conv.artistId,
                  artistName: artist?.name,
                  artistPhoto: artist?.photoUrl,
                  artistOwnerId: artist?.ownerId,
                  peerName: author?.displayName || (other ? displayNames.get(other) : null),
                  peerPhoto: author?.photoURL,
                })
              : null;
          const displayName = face?.title || conv.title || `Group (${conv.participants.length})`;
          const avatarElement = (
            <DmAvatar name={displayName} size={40} photoURL={face?.photoURL} />
          );

          const unread = unreadIds.has(conv.id);

          return (
            <button
              key={conv.id}
              onClick={() => onSelectConversation(conv.id)}
              aria-label={unread ? chatRowLabel(displayName, true) : undefined}
              className={`w-full p-4 text-left border-b border-border hover:bg-muted/50 transition-colors ${
                selectedConversationId === conv.id ? 'bg-muted' : ''
              }`}
            >
              <div className="flex items-start gap-3">
                {avatarElement}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between mb-1">
                    <span className="flex min-w-0 items-center gap-2">
                      <h3 className={`${unread ? 'font-semibold' : 'font-medium'} text-sm truncate`}>{displayName}</h3>
                      <InboxUnreadDot unread={unread} />
                    </span>
                    {conv.lastMessageAt && (
                      <span className="text-xs text-muted-foreground flex-shrink-0 ml-2">
                        {formatDistanceToNow(new Date(conv.lastMessageAt), { addSuffix: true })}
                      </span>
                    )}
                  </div>
                  {conv.lastMessagePreview && (
                    <p className="text-sm text-muted-foreground truncate">
                      {conv.lastMessagePreview}
                    </p>
                  )}
                </div>
              </div>
            </button>
          );
        })}
      </div>
      )}
    </div>
  );
}

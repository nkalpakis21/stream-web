'use client';

import { useEffect, useState, useRef } from 'react';
import { useAuth } from '@/components/providers/AuthProvider';
import { markNotificationRead, getUnreadNotifications } from '@/lib/services/notifications';
import { useRouter } from 'next/navigation';
import type { NotificationDocument } from '@/types/firestore';
import { LISTENER_NAME, noticePath, noticeTitle } from '@/lib/notifications/copy';
import { getInitials } from '@/lib/utils/avatar';
import { formatDistanceToNow } from 'date-fns';

// Serialized notification for client components
type SerializedNotificationDocument = Omit<NotificationDocument, 'createdAt'> & {
  createdAt: number;
};

function noticeLabel(notification: SerializedNotificationDocument): string {
  return noticeTitle(notification);
}

function noticeHref(notification: SerializedNotificationDocument): string {
  return noticePath(notification);
}

/** Song covers are a 12px rounded square. People stay on a circle. */
export const SONG_COVER_RADIUS_PX = 12;

function NoticeMark({ notification }: { notification: SerializedNotificationDocument }) {
  const [photoFailed, setPhotoFailed] = useState(false);
  const person =
    notification.type === 'follow' ||
    notification.type === 'like' ||
    notification.type === 'comment';
  if (person) {
    const name = notification.actorNames?.[0]?.trim() || LISTENER_NAME;
    const photo = notification.actorPhotoURL?.trim();
    if (photo && !photoFailed) {
      return (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={photo}
          alt=""
          width={40}
          height={40}
          className="h-10 w-10 shrink-0 rounded-full object-cover"
          onError={() => setPhotoFailed(true)}
        />
      );
    }
    return (
      <span
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xs font-semibold"
        style={{ background: '#14141C', color: '#E8E6F2', border: '1px solid #2A2A38' }}
        aria-hidden="true"
      >
        {getInitials(name)}
      </span>
    );
  }
  if (notification.songCoverUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={notification.songCoverUrl}
        alt=""
        width={40}
        height={40}
        className="h-10 w-10 shrink-0 object-cover"
        style={{ borderRadius: SONG_COVER_RADIUS_PX }}
      />
    );
  }
  return (
    <div
      className="flex h-10 w-10 shrink-0 items-center justify-center bg-accent/10"
      style={{ borderRadius: SONG_COVER_RADIUS_PX }}
    >
      <span className="text-xs font-semibold text-accent">New</span>
    </div>
  );
}

interface NotificationsDropdownProps {
  isOpen: boolean;
  onClose: () => void;
}

export function NotificationsDropdown({ isOpen, onClose }: NotificationsDropdownProps) {
  const { user } = useAuth();
  const router = useRouter();
  const [notifications, setNotifications] = useState<SerializedNotificationDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!user || !isOpen) {
      setNotifications([]);
      setLoading(false);
      return;
    }

    // Use getDocs instead of onSnapshot to avoid duplicate listeners
    const loadNotifications = async () => {
      setLoading(true);
      try {
        const unread = await getUnreadNotifications(user.uid);
        setNotifications(
          unread.map(notif => ({
            ...notif,
            createdAt: notif.createdAt.toMillis(),
          }))
        );
      } catch (error) {
        console.error('Failed to load notifications:', error);
      } finally {
        setLoading(false);
      }
    };

    loadNotifications();
  }, [user, isOpen]);

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        onClose();
      }
    };

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
    }
  }, [isOpen, onClose]);

  const handleNotificationClick = async (notification: SerializedNotificationDocument) => {
    const href = noticeHref(notification);
    try {
      await markNotificationRead(notification.id);
      setNotifications(prev => prev.filter(n => n.id !== notification.id));
      await new Promise(resolve => setTimeout(resolve, 100));
      if (href) router.push(href);
      onClose();
    } catch (error) {
      console.error('Failed to mark notification as read:', error);
      if (href) router.push(href);
      onClose();
    }
  };

  if (!isOpen) return null;

  return (
    <>
      {/* Backdrop */}
      <div 
        className="fixed inset-0 z-40 bg-black/20 backdrop-blur-sm"
        onClick={onClose}
      />
      
      {/* Dropdown */}
      <div
        ref={dropdownRef}
        className="fixed right-4 sm:right-6 md:right-8 top-[72px] sm:top-[80px] w-[calc(100vw-2rem)] sm:w-[360px] md:w-[400px] max-h-[500px] bg-card border border-border/50 rounded-xl shadow-2xl overflow-hidden z-50 animate-in fade-in slide-in-from-top-2 duration-200"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-border/50">
          <h3 className="text-lg font-semibold text-foreground">Notifications</h3>
        </div>

        {/* Content */}
        <div className="overflow-y-auto max-h-[420px]">
          {loading ? (
            <div className="px-6 py-12 text-center">
              <div className="inline-block w-6 h-6 border-2 border-accent border-t-transparent rounded-full animate-spin" />
            </div>
          ) : notifications.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <p className="text-sm text-muted-foreground">No new notifications</p>
            </div>
          ) : (
            <div className="divide-y divide-border/50">
              {notifications.map((notification) => {
                const timeAgo = formatDistanceToNow(new Date(notification.createdAt), {
                  addSuffix: true,
                });

                return (
                  <button
                    key={notification.id}
                    onClick={() => handleNotificationClick(notification)}
                    className="w-full px-6 py-4 text-left hover:bg-muted/50 transition-colors group"
                  >
                    <div className="flex items-start gap-3">
                      <NoticeMark notification={notification} />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-foreground group-hover:text-accent transition-colors">
                          {noticeLabel(notification)}
                        </p>
                        {notification.type === 'comment' && notification.body ? (
                          <p className="text-xs text-muted-foreground mt-1">
                            {notification.body}
                          </p>
                        ) : null}
                        <p className="text-xs text-muted-foreground mt-1">
                          {timeAgo}
                        </p>
                      </div>
                      <div className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#FF4D6A] ring-2 ring-[#0A0A10]" />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        {notifications.length > 0 && (
          <div className="px-6 py-3 border-t border-border/50 bg-muted/30">
            <p className="text-xs text-muted-foreground text-center">
              {notifications.length} unread notification{notifications.length !== 1 ? 's' : ''}
            </p>
          </div>
        )}
      </div>
    </>
  );
}


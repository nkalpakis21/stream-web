'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { useAuth } from '@/components/providers/AuthProvider';
import { UserMenu } from '@/components/navigation/UserMenu';
import { DmUnreadBadge } from '@/components/navigation/DmUnreadBadge';
import { useUnreadDmCount } from '@/hooks/useUnreadDmCount';
import { showChatNavDot } from '@/lib/dm/safety';
import { Logo } from '@/components/branding/Logo';
import { CreateEntrySheet } from '@/components/create/CreateEntrySheet';
import { authHref } from '@/lib/auth/returnTo';
import { ANALYTICS_EVENTS, trackEvent } from '@/lib/analytics/track';
import { CREATE_ARTIST_HREF, createEntryTarget } from '@/lib/create/paths';
import { useOwnedArtistCount } from '@/hooks/useOwnedArtistCount';
import { isCreatePath } from '@/lib/listen/surface';
import { isSongPagePath } from '@/lib/songs/paths';

const navLinks = [
  { href: '/discover', label: 'Discover' },
  { href: '/artists', label: 'Artists' },
  { href: '/feed', label: 'Feed', requireAuth: true },
];

const iceCtaStyle = {
  minHeight: 44,
  borderRadius: 12,
  background: 'var(--accent-cta, #E8E6F2)',
  color: 'var(--accent-ink, #0A0A10)',
  fontSize: 14,
  lineHeight: '20px',
} as const;

const ghostCtaStyle = {
  minHeight: 44,
  borderRadius: 12,
  background: 'transparent',
  color: 'var(--ink, #F5F4F8)',
  border: '1px solid var(--line, #2A2A38)',
  fontSize: 14,
  lineHeight: '20px',
} as const;

export function SiteHeader() {
  const { user } = useAuth();
  const dmUnread = useUnreadDmCount();
  const pathname = usePathname();
  const { hasArtists } = useOwnedArtistCount();
  const [createOpen, setCreateOpen] = useState(false);
  const openCreateSheet = Boolean(user) && createEntryTarget({ signedIn: true, hasArtists }) === 'sheet';
  const onAuthPage = pathname === '/signin' || pathname === '/signup';
  const songPage = isSongPagePath(pathname);
  const hideLoggedOutCreate = onAuthPage || isCreatePath(pathname) || songPage;
  const returnTo = onAuthPage ? '/discover' : pathname;
  const visibleLinks =
    songPage && !user ? [] : navLinks.filter((link) => !link.requireAuth || user);

  return (
    <header
      className="sticky top-0 z-50"
      style={{
        background: 'var(--bg)',
        borderBottom: '1px solid var(--line)',
        paddingTop: 'env(safe-area-inset-top, 0px)',
      }}
    >
      <div
        className="mx-auto flex max-w-7xl items-center gap-3 px-3 sm:gap-4 sm:px-6"
        style={{ height: 'var(--header-h, 56px)' }}
      >
        <div className="flex min-w-0 items-center gap-2 sm:gap-4">
          <Logo variant="compact" className="max-[380px]:[&>span]:hidden" />
          <nav
            className="hidden min-w-0 items-center gap-0.5 overflow-x-auto sm:flex"
            aria-label="Primary"
          >
            {visibleLinks.map((link) => {
              const active =
                link.href === '/discover'
                  ? pathname === '/discover'
                  : pathname === link.href || pathname.startsWith(`${link.href}/`);
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  className="inline-flex shrink-0 items-center px-2.5 font-medium transition-colors"
                  style={{
                    minHeight: 44,
                    fontSize: 14,
                    lineHeight: '20px',
                    color: active ? 'var(--ink)' : 'var(--mute)',
                  }}
                >
                  {link.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="ml-auto flex shrink-0 items-center gap-2">
          {user ? (
            <>
              <Link
                href="/chat"
                aria-label={showChatNavDot(dmUnread) ? 'Chat, unread' : undefined}
                className="relative inline-flex items-center gap-1 px-2.5 font-medium"
                style={{
                  minHeight: 44,
                  fontSize: 14,
                  lineHeight: '20px',
                  color: pathname.startsWith('/chat') ? 'var(--ink)' : 'var(--mute)',
                }}
              >
                Chat
                <DmUnreadBadge count={dmUnread} />
              </Link>
              {openCreateSheet ? (
                <button
                  type="button"
                  className="inline-flex items-center justify-center px-3 font-semibold sm:px-4"
                  style={iceCtaStyle}
                  onClick={() => {
                    trackEvent(ANALYTICS_EVENTS.CTA_CREATE_HEADER);
                    setCreateOpen(true);
                  }}
                >
                  Create
                </button>
              ) : (
                <Link
                  href={CREATE_ARTIST_HREF}
                  className="inline-flex items-center justify-center px-3 font-semibold sm:px-4"
                  style={iceCtaStyle}
                  onClick={() => trackEvent(ANALYTICS_EVENTS.CTA_CREATE_HEADER)}
                >
                  Create
                </Link>
              )}
              <UserMenu dmUnread={dmUnread} />
              <CreateEntrySheet open={createOpen} onOpenChange={setCreateOpen} />
            </>
          ) : (
            <>
              {hideLoggedOutCreate ? null : (
                <Link
                  href={CREATE_ARTIST_HREF}
                  className="inline-flex items-center justify-center px-3 font-semibold sm:px-4"
                  style={iceCtaStyle}
                  onClick={() => trackEvent(ANALYTICS_EVENTS.CTA_CREATE_HEADER)}
                >
                  Create artist
                </Link>
              )}
              <Link
                href={authHref('/signin', returnTo)}
                className="inline-flex items-center justify-center px-3 font-semibold sm:px-4"
                style={hideLoggedOutCreate ? iceCtaStyle : ghostCtaStyle}
              >
                Log in
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}

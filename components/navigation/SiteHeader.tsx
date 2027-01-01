'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/components/providers/AuthProvider';
import { UserMenu } from '@/components/navigation/UserMenu';
import { DmUnreadBadge } from '@/components/navigation/DmUnreadBadge';
import { useUnreadDmCount } from '@/hooks/useUnreadDmCount';
import { dmNavLabel } from '@/lib/dm/safety';
import { Logo } from '@/components/branding/Logo';
import { authHref } from '@/lib/auth/returnTo';
import { isSongPagePath } from '@/lib/songs/paths';
import { isStudioPath } from '@/lib/listen/surface';

const navLinks = [
  { href: '/discover', label: 'Discover' },
  { href: '/artists', label: 'Artists' },
  { href: '/feed', label: 'Feed', requireAuth: true },
  { href: '/dashboard', label: 'Studio', requireAuth: true },
];

const iceCtaStyle = {
  minHeight: 44,
  borderRadius: 12,
  background: 'var(--accent-cta, #E8E6F2)',
  color: 'var(--accent-ink, #0A0A10)',
  fontSize: 14,
  lineHeight: '20px',
} as const;

export function SiteHeader() {
  const { user } = useAuth();
  const dmUnread = useUnreadDmCount();
  const pathname = usePathname();
  const onAuthPage = pathname === '/signin' || pathname === '/signup';
  const songPage = isSongPagePath(pathname);
  const studioChrome = Boolean(user) && isStudioPath(pathname);
  const returnTo = onAuthPage ? '/discover' : pathname;
  const visibleLinks =
    songPage && !user ? [] : navLinks.filter((link) => !link.requireAuth || user);

  return (
    <header
      className={`sticky top-0 z-50 ${studioChrome ? 'max-md:hidden' : ''}`}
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
                aria-label={dmNavLabel(dmUnread)}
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
              <UserMenu dmUnread={dmUnread} />
            </>
          ) : (
            <Link
              href={authHref('/signin', returnTo)}
              className="inline-flex items-center justify-center px-3 font-semibold sm:px-4"
              style={iceCtaStyle}
            >
              Log in
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}

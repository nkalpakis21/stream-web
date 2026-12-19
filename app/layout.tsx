import { Suspense } from 'react';
import type { Metadata, Viewport } from 'next';
import Script from 'next/script';
import { Figtree, Playfair_Display } from 'next/font/google';
import './globals.css';
import { AuthProvider } from '@/components/providers/AuthProvider';
import { BlocksProvider } from '@/components/providers/BlocksProvider';
import { CoverModerationProvider } from '@/components/providers/CoverModerationProvider';
import { isCoverModerationEnabled } from '@/lib/covers/moderation';
import { SolanaWalletProvider } from '@/components/providers/SolanaWalletProvider';
import { SongPlayerProvider } from '@/components/songs/SongPlayerProvider';
import { AnalyticsProvider } from '@/components/providers/AnalyticsProvider';
import { Footer } from '@/components/layout/Footer';
import { SiteHeader } from '@/components/navigation/SiteHeader';
import { MobileTabBar } from '@/components/navigation/MobileTabBar';
import { SongJobBar } from '@/components/songs/SongJobBar';
import { BrowseReturnTracker } from '@/components/create/BrowseReturnTracker';
import { ListenSurface } from '@/components/listen/ListenSurface';
import {
  SITE_NAME,
  SITE_WWW_ORIGIN,
  THEME_COLOR,
  brandOgImageMeta,
  brandOgImageUrl,
  publicUrl,
} from '@/lib/brand/site';
import { SIGNED_IN_HINT_SCRIPT } from '@/lib/auth/notFoundRecovery';

const figtree = Figtree({
  subsets: ['latin'],
  variable: '--font-figtree',
  display: 'swap',
  weight: ['400', '500', '600', '700'],
});

const playfairDisplay = Playfair_Display({
  subsets: ['latin'],
  variable: '--font-playfair',
  display: 'swap',
  weight: ['500', '600', '700'],
});

const siteDescription = 'Listen and create on Streamstar.';
const brandOgImage = brandOgImageMeta();

export const metadata: Metadata = {
  metadataBase: new URL(SITE_WWW_ORIGIN),
  title: {
    default: SITE_NAME,
    template: `%s · ${SITE_NAME}`,
  },
  description: siteDescription,
  applicationName: SITE_NAME,
  alternates: { canonical: publicUrl('/') },
  icons: {
    icon: [
      { url: '/icon-16x16.png', sizes: '16x16', type: 'image/png' },
      { url: '/icon-32x32.png', sizes: '32x32', type: 'image/png' },
      { url: '/icon.svg', type: 'image/svg+xml' },
    ],
    apple: [{ url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
  manifest: '/site.webmanifest',
  openGraph: {
    title: SITE_NAME,
    description: siteDescription,
    url: publicUrl('/'),
    siteName: SITE_NAME,
    type: 'website',
    images: [brandOgImage],
  },
  twitter: {
    card: 'summary_large_image',
    title: SITE_NAME,
    description: siteDescription,
    images: [brandOgImageUrl()],
  },
};

export const viewport: Viewport = {
  themeColor: THEME_COLOR,
  colorScheme: 'dark',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={`dark listen ${figtree.variable} ${playfairDisplay.variable}`}
      suppressHydrationWarning
    >
      <body className="font-sans antialiased flex flex-col min-h-screen overflow-x-hidden bg-background text-foreground">
        <Script id="ss-signed-in-hint" strategy="beforeInteractive">
          {SIGNED_IN_HINT_SCRIPT}
        </Script>
        <ListenSurface />
        <AnalyticsProvider>
          <AuthProvider>
            <BlocksProvider>
              <CoverModerationProvider enabled={isCoverModerationEnabled()}>
                <SolanaWalletProvider>
                  <SongPlayerProvider>
                    <SiteHeader />
                    <div className="listen-chrome flex min-h-0 flex-1 flex-col pb-[calc(var(--tab-h,56px)+env(safe-area-inset-bottom,0px))] md:pb-0">
                      <div className="flex-1">{children}</div>
                      <Footer />
                    </div>
                    <Suspense fallback={null}>
                      <BrowseReturnTracker />
                    </Suspense>
                    <SongJobBar />
                    <MobileTabBar />
                  </SongPlayerProvider>
                </SolanaWalletProvider>
              </CoverModerationProvider>
            </BlocksProvider>
          </AuthProvider>
        </AnalyticsProvider>
      </body>
    </html>
  );
}

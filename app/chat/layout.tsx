import type { Metadata, Viewport } from 'next';

export const metadata: Metadata = {
  title: 'Chat',
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  viewportFit: 'cover',
  interactiveWidget: 'resizes-content',
};

export default function ChatLayout({ children }: { children: React.ReactNode }) {
  return children;
}

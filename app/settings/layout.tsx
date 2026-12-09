import type { Metadata } from 'next';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Account settings',
  robots: { index: false, follow: false },
};

export default function AccountSettingsLayout({ children }: { children: React.ReactNode }) {
  return children;
}

'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/components/providers/AuthProvider';
import { BlockedAccounts } from '@/components/settings/BlockedAccounts';
import { PageHeader } from '@/components/navigation/PageHeader';
import { authHref, currentReturnTo } from '@/lib/auth/returnTo';

export default function AccountSettingsPage() {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (loading || user) return;
    router.replace(authHref('/signin', currentReturnTo('/settings')));
  }, [loading, router, user]);

  if (loading || !user) {
    return (
      <div className="min-h-screen bg-background">
        <PageHeader title="Account" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <PageHeader title="Account" />
      <main className="account-settings">
        <BlockedAccounts />
      </main>
    </div>
  );
}

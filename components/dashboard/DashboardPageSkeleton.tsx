'use client';

import { DashboardTabs } from '@/components/dashboard/DashboardTabs';
import { StudioCreateTiles } from '@/components/dashboard/StudioCreateTiles';
import { PageHeader } from '@/components/navigation/PageHeader';

/** Studio chrome. The create cards are the same ones the overview renders. */
export function DashboardPageSkeleton() {
  return (
    <div className="min-h-screen bg-background">
      <PageHeader title="Studio" />
      <main className="mx-auto max-w-7xl px-4 pt-4 pb-6 sm:px-6 lg:px-8 lg:pb-10">
        <div className="mb-8 overflow-x-auto">
          <DashboardTabs activeTab="overview" onTabChange={() => {}} />
        </div>
        <div className="min-h-[60vh]">
          <StudioCreateTiles />
        </div>
      </main>
    </div>
  );
}

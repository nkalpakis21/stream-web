'use client';

import { DashboardTabs } from '@/components/dashboard/DashboardTabs';
import { StudioCreateTiles } from '@/components/dashboard/StudioCreateTiles';

/** Studio chrome. The create cards are the same ones the overview renders. */
export function DashboardPageSkeleton() {
  return (
    <div className="min-h-screen bg-background">
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-10">
        <div className="mb-8">
          <h1 className="mb-2 text-2xl font-bold tracking-tight text-foreground sm:text-3xl lg:text-4xl">
            Studio
          </h1>
          <p className="text-muted-foreground">Create artists and generate songs.</p>
        </div>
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

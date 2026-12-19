function TileSkeleton() {
  return (
    <div>
      <div className="aspect-square w-full rounded-[12px] bg-muted" />
      <div className="mt-2 h-3 w-4/5 rounded bg-muted" />
      <div className="mt-1 h-3 w-3/5 rounded bg-muted" />
    </div>
  );
}

export function HomeListenSkeleton() {
  return (
    <div className="mx-auto max-w-7xl animate-pulse px-4 py-6 sm:px-6 sm:py-10">
      <div className="mb-6 h-[181px] rounded-2xl bg-muted min-[1024px]:hidden" />
      <div className="grid items-start gap-6 min-[1024px]:grid-cols-[minmax(0,1fr)_320px] min-[1280px]:grid-cols-[minmax(0,1fr)_360px]">
        <div className="hidden min-h-[420px] rounded-2xl bg-muted min-[1024px]:col-start-2 min-[1024px]:row-start-1 min-[1024px]:block" />
        <div className="min-[1024px]:col-start-1 min-[1024px]:row-start-1">
          <div className="mb-6 h-24 rounded-2xl bg-muted" />
          <div className="mb-3 h-8 w-24 rounded bg-muted" />
          <div className="grid grid-cols-3 gap-x-3 gap-y-3.5 sm:grid-cols-4">
            {Array.from({ length: 8 }).map((_, index) => (
              <div key={index} className={index >= 6 ? 'hidden sm:block' : undefined}>
                <TileSkeleton />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

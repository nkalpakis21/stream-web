function TileSkeleton() {
  return (
    <div className="w-20">
      <div className="h-20 w-20 rounded-[12px] bg-muted" />
      <div className="mt-2 h-3 w-16 rounded bg-muted" />
      <div className="mt-1 h-3 w-12 rounded bg-muted" />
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
          <div className="flex gap-2.5 overflow-hidden">
            {Array.from({ length: 8 }).map((_, index) => (
              <TileSkeleton key={index} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Skeleton loaders — placeholder while data is loading
 */
'use client';

export function PosterSkeleton() {
  return (
    <div className="animate-pulse">
      <div className="aspect-2/3 w-full rounded-rq bg-rq-surface" />
      <div className="mt-2 space-y-1.5">
        <div className="h-3 w-3/4 rounded-rq bg-rq-surface" />
        <div className="h-2.5 w-1/2 rounded-rq bg-rq-surface" />
      </div>
    </div>
  );
}

/** Same grid as the real posters (request.css .rq-posters); `row` = one full row, as on the home page. */
export function PosterGridSkeleton({ count = 8, row = false }: { count?: number; row?: boolean }) {
  return (
    <div className={row ? 'rq-posters rq-posters--row' : 'rq-posters'}>
      {Array.from({ length: count }).map((_, i) => (
        <PosterSkeleton key={i} />
      ))}
    </div>
  );
}

export function HeroSkeleton() {
  return (
    <div className="relative h-[240px] w-full overflow-hidden rounded-rq bg-rq-surface md:h-[280px] animate-pulse">
      <div className="absolute inset-x-0 bottom-0 p-5 md:p-7">
        <div className="h-7 w-2/3 rounded-rq bg-rq-raised" />
        <div className="mt-2 h-3 w-1/3 rounded-rq bg-rq-raised" />
        <div className="mt-4 flex gap-2">
          <div className="h-11 w-24 rounded-rq bg-rq-raised" />
          <div className="h-11 w-24 rounded-rq bg-rq-raised" />
        </div>
      </div>
    </div>
  );
}

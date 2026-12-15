/** Сіра заглушка на місці даних, поки вони вантажаться. */
export function Skeleton({ className = "" }: { className?: string }) {
  return <span aria-hidden="true" className={`block animate-pulse rounded-[11px] bg-fill motion-reduce:animate-none ${className}`} />;
}

/** Картка-рядки в завантаженні: стільки ж рядків, скільки зазвичай. */
export function SkeletonRows({ rows = 3 }: { rows?: number }) {
  return (
    <div role="status" aria-label="Завантаження" className="overflow-hidden rounded-[22px] bg-surface">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex min-h-14 items-center gap-3.5 px-4 shadow-[0_1px_0_var(--line)]">
          <Skeleton className="size-[26px] flex-none rounded-full" />
          <Skeleton className="h-4 flex-1" />
        </div>
      ))}
    </div>
  );
}

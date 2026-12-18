import { Skeleton } from '@/components/ui/Skeleton';

export default function EventsLoading() {
  return (
    <div className="min-h-screen" style={{ background: 'var(--bg)' }}>
      <div className="px-6 pt-24 pb-10 max-w-4xl">
        <Skeleton className="h-3 w-32 mb-3" />
        <Skeleton className="h-9 w-40 mb-4" />
        <Skeleton className="h-4 w-56" />
      </div>
      <main className="px-6 py-4 max-w-4xl">
        <div className="space-y-1" aria-label="Loading events">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="flex items-center justify-between py-3" style={{ borderBottom: '1px solid var(--border-subtle)' }}>
              <div className="flex-1 min-w-0 pl-4 space-y-2">
                <Skeleton className="h-4 w-56" />
                <div className="flex gap-4">
                  <Skeleton className="h-3 w-24" />
                  <Skeleton className="h-3 w-32" />
                </div>
              </div>
              <Skeleton className="h-10 w-10 rounded-lg" />
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}

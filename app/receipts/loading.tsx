import { Skeleton } from '@/components/ui/Skeleton';

export default function ReceiptsLoading() {
  return (
    <div className="min-h-screen" style={{ background: 'var(--bg)' }}>
      <div className="max-w-6xl mx-auto px-6 pt-32 pb-20">
        <Skeleton className="h-3 w-24 mb-3" />
        <Skeleton className="h-9 w-72 mb-3" />
        <Skeleton className="h-4 w-64 mb-10" />
        <div className="border rounded-xl overflow-hidden" style={{ borderColor: 'var(--border-subtle)' }}>
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="flex items-center gap-4 py-3 px-4" style={{ borderBottom: '1px solid var(--border-subtle)' }}>
              <Skeleton className="h-12 w-12 rounded-md flex-shrink-0" />
              <div className="flex-1 min-w-0 space-y-2">
                <Skeleton className="h-3.5 w-40" />
                <Skeleton className="h-3 w-56" />
              </div>
              <Skeleton className="h-4 w-14" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

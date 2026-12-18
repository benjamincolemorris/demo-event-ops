// Global route-transition fallback — shows during client-side navigations
// before the target segment's own loading state resolves. Renders a soft
// full-screen shimmer band so we never blank-flash between routes.
import { Skeleton } from '@/components/ui/Skeleton';

export default function RootLoading() {
  return (
    <div
      role="status"
      aria-label="Loading page"
      className="min-h-screen"
      style={{ background: 'var(--bg)' }}
    >
      <div className="px-6 pt-24 max-w-5xl mx-auto space-y-8">
        <div className="space-y-3">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-9 w-64" />
        </div>
        <div className="space-y-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="flex items-center gap-4 py-4" style={{ borderBottom: '1px solid var(--border-subtle)' }}>
              <div className="flex-1 space-y-2">
                <Skeleton className="h-4 w-56" />
                <Skeleton className="h-3 w-40" />
              </div>
              <Skeleton className="h-8 w-8 rounded-lg" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

import { Skeleton } from '@/components/ui/Skeleton';

export default function InventoryLoading() {
  return (
    <div className="min-h-screen" style={{ background: 'var(--bg)' }}>
      <div className="px-6 pt-24 pb-6" style={{ borderBottom: '1px solid var(--border-subtle)' }}>
        <Skeleton className="h-3 w-32 mb-3" />
        <Skeleton className="h-10 w-48" />
      </div>
      <main className="px-5 py-6">
        <div className="space-y-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="rounded-xl border p-5" style={{ borderColor: 'var(--border-subtle)', background: 'var(--surface)' }}>
              <div className="flex items-center gap-4">
                <Skeleton className="h-4 w-32" />
                <Skeleton className="h-3 w-20" />
                <div className="flex-1" />
                <Skeleton className="h-3 w-16" />
              </div>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}

import { cn } from '@/lib/utils';

/**
 * Shape-shaped shimmer placeholder. Prefer this over a spinner —
 * it tells the user what's coming, not just that something's coming.
 */
export function Skeleton({ className, ...rest }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      aria-hidden
      className={cn(
        'relative overflow-hidden rounded-md bg-[rgba(255,255,255,0.04)]',
        'before:absolute before:inset-0 before:-translate-x-full',
        'before:animate-[shimmer_1.8s_ease-in-out_infinite]',
        'before:bg-gradient-to-r before:from-transparent before:via-[rgba(255,255,255,0.045)] before:to-transparent',
        className,
      )}
      {...rest}
    />
  );
}

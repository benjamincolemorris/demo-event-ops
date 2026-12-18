'use client';

import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { forwardRef, type ComponentPropsWithoutRef, type ElementRef } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

// Sheet is a Radix Dialog styled as a slide-in panel from an edge — bottom
// on mobile is the workhorse (iOS Safari native feel), right for desktop
// drawers, left for nav. Focus trap + ESC + click-outside come free.

export const Sheet = DialogPrimitive.Root;
export const SheetTrigger = DialogPrimitive.Trigger;
export const SheetClose = DialogPrimitive.Close;
export const SheetPortal = DialogPrimitive.Portal;

const SheetOverlay = forwardRef<
  ElementRef<typeof DialogPrimitive.Overlay>,
  ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay>
>(function SheetOverlay({ className, ...props }, ref) {
  return (
    <DialogPrimitive.Overlay
      ref={ref}
      className={cn('ui-overlay fixed inset-0 z-[9990]', className)}
      style={{
        background: 'rgba(0,0,0,0.50)',
        backdropFilter: 'blur(16px) saturate(180%)',
        WebkitBackdropFilter: 'blur(16px) saturate(180%)',
      }}
      {...props}
    />
  );
});

const sheetVariants = cva(
  ['fixed z-[9995] flex flex-col gap-0 border focus:outline-none'],
  {
    variants: {
      side: {
        bottom:
          'ui-sheet-bottom inset-x-0 bottom-0 rounded-t-3xl border-b-0 max-h-[92vh] pb-[max(20px,env(safe-area-inset-bottom))]',
        top:
          'ui-sheet-top inset-x-0 top-0 rounded-b-3xl border-t-0 max-h-[92vh] pt-[max(20px,env(safe-area-inset-top))]',
        right:
          'ui-sheet-right inset-y-0 right-0 w-[min(92vw,420px)] border-r-0',
        left:
          'ui-sheet-left inset-y-0 left-0 w-[min(92vw,420px)] border-l-0',
      },
    },
    defaultVariants: { side: 'bottom' },
  },
);

export interface SheetContentProps
  extends ComponentPropsWithoutRef<typeof DialogPrimitive.Content>,
    VariantProps<typeof sheetVariants> {
  hideClose?: boolean;
  hideHandle?: boolean;
}

export const SheetContent = forwardRef<
  ElementRef<typeof DialogPrimitive.Content>,
  SheetContentProps
>(function SheetContent({ className, side, hideClose, hideHandle, children, ...props }, ref) {
  return (
    <SheetPortal>
      <SheetOverlay />
      <DialogPrimitive.Content
        ref={ref}
        className={cn(sheetVariants({ side }), className)}
        style={{
          background: 'linear-gradient(180deg, var(--surface-elevated) 0%, var(--surface) 100%)',
          borderColor: 'var(--border)',
          color: 'var(--text-primary)',
          boxShadow: '0 -24px 80px rgba(0,0,0,0.65)',
        }}
        {...props}
      >
        {side === 'bottom' && !hideHandle && (
          <div className="flex justify-center pt-3 pb-1">
            <div
              className="w-10 h-1 rounded-full"
              style={{ background: 'var(--border-strong)' }}
              aria-hidden
            />
          </div>
        )}
        {children}
        {!hideClose && (
          <DialogPrimitive.Close
            aria-label="Close"
            className="absolute right-4 top-4 rounded-md p-1.5 opacity-70 transition-opacity hover:opacity-100 focus:outline-none focus-visible:ring-2"
          >
            <X size={16} strokeWidth={1.5} />
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Content>
    </SheetPortal>
  );
});

export function SheetHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('px-6 pt-2 pb-4 flex flex-col gap-1.5', className)} {...props} />;
}

export function SheetFooter({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'mt-auto px-6 pt-4 pb-2 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end border-t',
        className,
      )}
      style={{ borderColor: 'var(--border-subtle)' }}
      {...props}
    />
  );
}

export const SheetTitle = forwardRef<
  ElementRef<typeof DialogPrimitive.Title>,
  ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(function SheetTitle({ className, ...props }, ref) {
  return (
    <DialogPrimitive.Title
      ref={ref}
      className={cn(
        'text-[20px] font-light tracking-[0.02em]',
        className,
      )}
      style={{ color: 'var(--text-primary)', fontFamily: 'var(--font-josefin), system-ui, sans-serif' }}
      {...props}
    />
  );
});

export const SheetDescription = forwardRef<
  ElementRef<typeof DialogPrimitive.Description>,
  ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(function SheetDescription({ className, ...props }, ref) {
  return (
    <DialogPrimitive.Description
      ref={ref}
      className={cn('text-[13px] leading-relaxed', className)}
      style={{ color: 'var(--text-muted)' }}
      {...props}
    />
  );
});

import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

/** shadcn-style class merger: dedupes tailwind classes when combined via cn(). */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

/**
 * Joins class names and lets later Tailwind classes win over earlier ones, as shadcn/ui
 * components expect.
 *
 * @param inputs - Class names, arrays or conditional objects, as `clsx` takes them.
 * @returns One class string with conflicting Tailwind classes merged.
 */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

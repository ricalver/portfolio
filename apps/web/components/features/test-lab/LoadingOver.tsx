/**
 * A part of `/tests` that is still loading.
 *
 * @packageDocumentation
 */

import type { ReactNode } from 'react';
import { OrbitRing } from '@/components/ui/orbit-ring';
import { cn } from '@/lib/utils';

/**
 * Grays out what it holds, which can't be used meanwhile, and turns a ring over it. Its size should
 * be close to that of the loaded part, so the page does not jump. With the class `static`, the gray
 * covers the nearest positioned parent instead, such as a whole card.
 */
export function LoadingOver({
  label,
  className,
  children,
}: {
  /** What is loading, for screen readers. */
  label: string;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <div aria-busy className={cn('relative', className)}>
      <div inert className="opacity-40 grayscale">
        {children}
      </div>
      <div className="absolute inset-0 grid place-items-center rounded-(--card-radius) bg-(--muted)/20 text-primary">
        <OrbitRing aria-hidden="true" className="size-14 motion-reduce:animate-none!" />
      </div>
      <p role="status" className="sr-only">
        {label}
      </p>
    </div>
  );
}

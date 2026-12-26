/**
 * `NotImplemented`: the red warning triangle beside a control for a planned feature that
 * doesn't work yet.
 *
 * @packageDocumentation
 */

import { TriangleAlert } from 'lucide-react';
import type { PhoneLabels } from './labels';

/** Props of {@link NotImplemented}. */
export interface NotImplementedProps {
  /** The phone's words. */
  readonly labels: PhoneLabels;
}

/**
 * A red triangle that says, to sight and to screen readers, that a feature isn't built yet.
 *
 * @param props - See {@link NotImplementedProps}.
 * @returns The mark, to put after a control's label.
 */
export function NotImplemented({ labels }: NotImplementedProps) {
  return (
    <span className="inline-flex shrink-0 text-(--phone-planned)" title={labels.notImplemented}>
      <TriangleAlert aria-hidden="true" className="size-4" />
      <span className="sr-only">{labels.notImplemented}</span>
    </span>
  );
}

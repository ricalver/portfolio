'use client';

/**
 * `SafariNotice`: says that the phone hasn't been tested in Safari yet, until the visitor closes
 * it. The page keeps it closed until it is loaded again.
 *
 * @packageDocumentation
 */

import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { PhoneLabels } from './labels';
import styles from './phone.module.css';

/** Props of {@link SafariNotice}. */
export interface SafariNoticeProps {
  /** Called by its close button. */
  readonly onClose: () => void;
  /** The phone's words. */
  readonly labels: PhoneLabels;
}

/**
 * The notice.
 *
 * @param props - See {@link SafariNoticeProps}.
 * @returns A banner with a close button.
 */
export function SafariNotice({ onClose, labels }: SafariNoticeProps) {
  return (
    <div
      role="note"
      className={cn(
        styles.ask,
        'flex items-start gap-1 rounded-xl py-1.5 pr-1.5 pl-3.5 text-[0.92rem] leading-snug',
      )}
    >
      <p className="m-0 min-w-0 flex-1 py-1.5">{labels.safariUntested}</p>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-9 shrink-0 rounded-[9px] text-muted-foreground hover:text-foreground"
        aria-label={labels.closeNotice}
        onClick={onClose}
      >
        <X aria-hidden="true" />
      </Button>
    </div>
  );
}

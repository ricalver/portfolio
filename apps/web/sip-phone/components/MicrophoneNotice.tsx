'use client';

/**
 * `MicrophoneNotice`: the small red badge the phone shows when the browser hasn't allowed the
 * microphone. Hovering or focusing it says why the phone needs it; clicking it adds how to
 * allow it.
 *
 * @packageDocumentation
 */

import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover';
import type { PhoneLabels } from './labels';

/** Props of {@link MicrophoneNotice}. */
export interface MicrophoneNoticeProps {
  /** The phone's words. */
  readonly labels: PhoneLabels;
}

/** How to allow the microphone in the common browsers and systems. */
function Instructions() {
  return (
    <div className="mt-3 flex flex-col gap-2 border-t border-border pt-3">
      <p className="m-0">
        If your browser shows a microphone prompt near the address bar, choose <b>Allow</b>. If you
        blocked it before:
      </p>
      <ul className="m-0 flex list-disc flex-col gap-1 pl-5">
        <li>
          <b>Chrome or Edge:</b> select the site controls icon left of the address, turn on{' '}
          <b>Microphone</b>, then call again.
        </li>
        <li>
          <b>Firefox:</b> select the crossed-out microphone in the address bar, remove the block,
          then call again.
        </li>
        <li>
          <b>Safari:</b> choose Safari, then Settings for This Website, and set <b>Microphone</b> to
          Allow.
        </li>
      </ul>
      <p className="m-0">
        Still blocked? Your system may keep browsers from the microphone. On Windows, open Settings,
        Privacy &amp; security, Microphone. On a Mac, open System Settings, Privacy &amp; Security,
        Microphone. Let your browser use it.
      </p>
    </div>
  );
}

/**
 * The microphone badge and its card.
 *
 * @param props - See {@link MicrophoneNoticeProps}.
 * @returns The badge, placed by its parent.
 */
export function MicrophoneNotice({ labels }: MicrophoneNoticeProps) {
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const badge = useRef<HTMLButtonElement>(null);
  const show = () => setOpen(true);
  const hide = () => {
    if (!expanded) setOpen(false);
  };
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setExpanded(false);
      }}
    >
      <PopoverAnchor asChild>
        <button
          ref={badge}
          type="button"
          aria-label={labels.microphoneNeeded}
          aria-expanded={open}
          onPointerEnter={show}
          onPointerLeave={hide}
          onFocus={show}
          onBlur={hide}
          onClick={() => {
            setOpen(true);
            setExpanded(true);
          }}
          className="relative flex size-6 items-center justify-center rounded-full bg-destructive font-bold text-white shadow-sm outline-offset-2 after:absolute after:-inset-2.5 after:content-[''] focus-visible:outline-2 focus-visible:outline-ring"
        >
          <span aria-hidden="true">!</span>
        </button>
      </PopoverAnchor>
      <PopoverContent
        side="top"
        align="start"
        className="w-72 text-sm"
        onOpenAutoFocus={(event) => {
          if (!expanded) event.preventDefault();
        }}
        // The badge sits outside the card; pressing it opens the card, so it must not close it.
        onInteractOutside={(event) => {
          if (event.target instanceof Node && badge.current?.contains(event.target)) {
            event.preventDefault();
          }
        }}
        onPointerEnter={show}
        onPointerLeave={hide}
      >
        <p className="m-0">{labels.microphoneWhy}</p>
        {expanded ? (
          <Instructions />
        ) : (
          <Button
            type="button"
            variant="link"
            className="mt-1 h-auto p-0"
            onClick={() => setExpanded(true)}
          >
            {labels.microphoneHow}
          </Button>
        )}
      </PopoverContent>
    </Popover>
  );
}

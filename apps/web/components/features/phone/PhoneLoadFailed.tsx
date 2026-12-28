'use client';

/**
 * Stands in the phone's corner when the phone did not load.
 *
 * @packageDocumentation
 */

import { X } from 'lucide-react';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { onPhoneOpenRequest } from '@/apps/sip-phone/core/open-request';
import { LoadFailed } from '@/components/shared/LoadBoundary';
import { Button } from '@/components/ui/button';
import { pagesWithoutPhone } from './pages';

/**
 * A small card that says the phone did not load, until closed. A button elsewhere on the page
 * that opens the phone, such as the home page's, brings it back.
 */
export function PhoneLoadFailed() {
  const pathname = usePathname();
  const [closed, setClosed] = useState(false);
  useEffect(() => onPhoneOpenRequest(() => setClosed(false)), []);
  if (closed || pagesWithoutPhone.includes(pathname)) return null;
  return (
    <section
      aria-label="Phone"
      className="fixed right-4 bottom-4 z-40 flex max-w-[calc(100vw-2rem)] items-start gap-2 rounded-xl border bg-popover p-4 text-popover-foreground shadow-xl"
    >
      <LoadFailed>The phone did not load.</LoadFailed>
      <Button
        variant="ghost"
        size="icon"
        className="-mt-1.5 -mr-1.5"
        aria-label="Close"
        onClick={() => setClosed(true)}
      >
        <X aria-hidden="true" />
      </Button>
    </section>
  );
}

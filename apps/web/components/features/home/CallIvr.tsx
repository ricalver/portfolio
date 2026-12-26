'use client';

/**
 * The way from the call ladder in the hero to the real thing: a button that opens the site's
 * phone, and a link to the tests that call the same IVR.
 *
 * @packageDocumentation
 */

import Link from 'next/link';
import { Phone } from 'lucide-react';
import { requestPhoneOpen } from '@/apps/sip-phone/core/open-request';
import { Button } from '@/components/ui/button';

/**
 * "Call the test IVR" and the link to its tests. The button only opens the phone: the visitor
 * places the call there, after reading that calls are recorded.
 */
export function CallIvr() {
  return (
    <div className="call-ivr">
      <Button variant="outline" data-needs-script onClick={requestPhoneOpen}>
        <Phone className="size-5" aria-hidden="true" />
        Call the test IVR
      </Button>
      <Link href="/tests">See the tests that run against it</Link>
    </div>
  );
}

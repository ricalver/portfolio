'use client';

/**
 * The 404 page's one-click broken-link report.
 *
 * @packageDocumentation
 */
import Link from 'next/link';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';

type ReportState = 'idle' | 'sending' | 'sent' | 'limited' | 'failed';

/** Nothing to subscribe to: the answer changes only from server render to hydration. */
const subscribe = () => () => {};

/**
 * "Tell me about a broken link": one press posts the missing address (path and query) and
 * the page the visitor came from to `/api/broken-link`, which emails the owner. The visitor
 * types nothing and no visitor details are sent.
 *
 * Before JavaScript runs (or without it) this is a plain link to the contact form, so the
 * report is never a dead button. Once sent, the button is replaced by a thank-you that takes
 * focus, so keyboard and screen reader users hear the result.
 */
export function BrokenLinkReport() {
  // False on the server and during hydration, true once the page runs in the browser.
  const ready = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const [state, setState] = useState<ReportState>('idle');
  const thanks = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (state === 'sent') thanks.current?.focus();
  }, [state]);

  if (!ready) {
    return (
      <Link href="/contact" className="text-link">
        Tell me about a broken link
      </Link>
    );
  }

  if (state === 'sent') {
    return (
      <p ref={thanks} tabIndex={-1} role="status" className="report-status">
        Thanks, the link is reported. I&rsquo;ll fix it.
      </p>
    );
  }

  async function report() {
    setState('sending');
    try {
      const response = await fetch('/api/broken-link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          path: window.location.pathname + window.location.search,
          referrer: document.referrer,
        }),
      });
      if (response.status === 429) setState('limited');
      else setState(response.ok ? 'sent' : 'failed');
    } catch {
      setState('failed');
    }
  }

  return (
    <>
      <button
        type="button"
        className="link-button text-link"
        disabled={state === 'sending'}
        aria-describedby="report-status"
        onClick={report}
      >
        {state === 'sending' ? 'Sending…' : 'Tell me about a broken link'}
      </button>
      <span id="report-status" role="status" className="report-status">
        {state === 'limited'
          ? 'That didn’t send: you’ve reported several links today already. Try again tomorrow.'
          : null}
        {state === 'failed' ? (
          <>
            That didn&rsquo;t send. Try again, or use the <Link href="/contact">contact form</Link>.
          </>
        ) : null}
      </span>
    </>
  );
}

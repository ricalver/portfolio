/**
 * Route `/terms`: the terms of use.
 *
 * @remarks
 * A plain-language draft written for this site, not legal advice. The owner should review it
 * (and add a governing-law clause for their jurisdiction if they want one) before launch.
 *
 * @packageDocumentation
 */

import type { Metadata } from 'next';
import Link from 'next/link';
import { legalUpdated } from '@/lib/legal';
import { site } from '@/lib/site';

/** Page title and description for search results and link previews. */
export const metadata: Metadata = {
  title: 'Terms of use',
  description: `The terms for using ${site.domain}.`,
};

/** The terms of use, in plain language. */
export default function TermsPage() {
  return (
    <div className="shell page legal-page">
      <header className="page-header">
        <h1>Terms of use</h1>
        <p className="lede">
          The short version: this is a personal portfolio. Read it, share it, learn from the code,
          and please do not misuse the contact form or the phone demo.
        </p>
        <p className="legal-updated">
          Last updated <time dateTime={legalUpdated.iso}>{legalUpdated.label}</time>
        </p>
      </header>
      <div className="prose">
        <h2>Who runs this site</h2>
        <p>
          {site.domain} is the personal portfolio of {site.name}. Using the site means you accept
          these terms. If you do not, please do not use it.
        </p>

        <h2>What you may do with the content</h2>
        <p>
          The writing, photo and design on this site belong to {site.name}. You are welcome to read,
          link to and share pages. Please do not copy them to present as your own.
        </p>
        <p>
          The site&rsquo;s source code is published separately under the MIT License, and you may
          use it as that license allows. See the <a href={site.repoUrl}>repository on GitHub</a>.
        </p>

        <h2>The contact form</h2>
        <p>
          Use the form to get in touch about work, a project or the site itself. Do not use it to
          send spam, advertising, malware, or anything unlawful or abusive, and do not try to
          overload or get around its checks. Messages like that may be blocked without reply.
        </p>
        <p>
          How the form handles what you send is explained in the{' '}
          <Link href="/privacy">privacy notice</Link>.
        </p>

        <h2>The phone demo</h2>
        <p>
          Calls to the phone demo are recorded, and the recording is emailed to {site.name}. Placing
          a call means you agree to be recorded. If you do not, please do not place one. What a
          recording holds and how long it is kept are explained in the{' '}
          <Link href="/privacy">privacy notice</Link>.
        </p>
        <p>
          The demo can only call its own sample menu, and calls end after about three minutes. Do
          not use it to say anything unlawful or abusive, or try to reach anything else through it.
        </p>

        <h2>Testing this site&rsquo;s security</h2>
        <p>
          The code is public so that it can be read. Please do not scan, load test or attack the
          live site. If you find a security problem, report it as described in the
          repository&rsquo;s <a href={`${site.repoUrl}/blob/main/SECURITY.md`}>security policy</a>.
        </p>

        <h2>No guarantees</h2>
        <p>
          The site and its demos are provided as they are, for information. They may change, break
          or go offline at any time, and nothing here is professional advice. To the extent the law
          allows, {site.name} is not liable for any loss from using the site or relying on its
          content.
        </p>

        <h2>Links to other sites</h2>
        <p>
          Links to GitHub, LinkedIn and other sites are provided for convenience. Those sites have
          their own terms and privacy policies, and {site.name} is not responsible for them.
        </p>

        <h2>Changes</h2>
        <p>
          These terms may be updated. The date at the top shows when they last changed. Questions
          about them are welcome through the <Link href="/contact">contact form</Link>.
        </p>
      </div>
    </div>
  );
}

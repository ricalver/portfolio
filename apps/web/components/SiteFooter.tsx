/**
 * Site footer.
 *
 * @packageDocumentation
 */

import Link from 'next/link';
import { site } from '@/lib/site';

/** Footer on every page: the repo link, GitHub and LinkedIn profiles, and the contact link. */
export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="shell footer-row">
        <p className="footer-note">
          This site is a working sample: its code, tests and pipeline are public.{' '}
          <a href={site.repoUrl}>Source on GitHub</a>
        </p>
        <ul className="footer-links" aria-label="Elsewhere">
          <li>
            <a href={site.githubUrl}>GitHub profile</a>
          </li>
          <li>
            <a href={site.linkedinUrl}>LinkedIn</a>
          </li>
          <li>
            <Link href="/contact">Send a message</Link>
          </li>
        </ul>
      </div>
    </footer>
  );
}

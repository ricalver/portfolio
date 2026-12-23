/**
 * Site footer.
 *
 * @packageDocumentation
 */

import Link from 'next/link';
import { ciBadgePath, ciRunsUrl } from '@/lib/badge';
import { legalPages, legalUpdated } from '@/lib/legal';
import { site } from '@/lib/site';
import { GitHubMark } from '@/components/shared/BrandMarks';

/**
 * Footer on every page. Left: the contact link (the profiles live in the hero and on the
 * contact page). Right:
 * the source repository and its CI status. Below: copyright and the legal pages.
 */
export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="shell footer-row">
        <ul className="footer-links" aria-label="Site">
          <li>
            <Link href="/contact">Contact</Link>
          </li>
        </ul>
        <ul className="footer-repo" aria-label="This site's code">
          <li>
            <a href={site.repoUrl} className="footer-repo-link" aria-label="Source on GitHub">
              <GitHubMark />
            </a>
          </li>
          <li>
            <a href={ciRunsUrl} className="footer-badge">
              {/* Served by the site from GitHub (ADR 0012); a plain img, so no SVG script runs. */}
              {/* eslint-disable-next-line @next/next/no-img-element -- a small SVG next/image would not optimize */}
              <img src={ciBadgePath} alt="CI build status" height={20} />
            </a>
          </li>
        </ul>
      </div>
      <div className="shell footer-legal">
        <p>
          &copy; {legalUpdated.iso.slice(0, 4)} {site.name}. Using this site means accepting the{' '}
          <Link href={legalPages[0].href}>{legalPages[0].label.toLowerCase()}</Link>; the{' '}
          <Link href={legalPages[1].href}>{legalPages[1].label.toLowerCase()}</Link> says what is
          collected and why.
        </p>
      </div>
    </footer>
  );
}

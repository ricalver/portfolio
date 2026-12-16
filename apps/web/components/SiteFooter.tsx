/**
 * Site footer.
 *
 * @packageDocumentation
 */

import Link from 'next/link';
import { ciBadgePath, ciRunsUrl } from '@/lib/badge';
import { legalPages, legalUpdated } from '@/lib/legal';
import { site } from '@/lib/site';

/**
 * Footer on every page. Left: the GitHub and LinkedIn profiles and the contact link. Right:
 * the source repository and its CI status. Below: copyright and the legal pages.
 */
export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="shell footer-row">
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
        <ul className="footer-repo" aria-label="This site's code">
          <li>
            <a href={site.repoUrl} className="footer-repo-link" aria-label="Source on GitHub">
              <GitHubMark />
            </a>
          </li>
          <li>
            <a href={ciRunsUrl} className="footer-badge">
              {/* Served by the site from GitHub (ADR 0012); a plain img, so no SVG script runs. */}
              {/* eslint-disable-next-line @next/next/no-img-element -- a small SVG next/image would not optimise */}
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

/** GitHub's mark (from Primer Octicons, MIT), drawn in the text colour. */
function GitHubMark() {
  return (
    <svg viewBox="0 0 16 16" width="24" height="24" aria-hidden="true" focusable="false">
      <path
        fill="currentColor"
        d="M8 0c4.42 0 8 3.58 8 8a8.013 8.013 0 0 1-5.45 7.59c-.4.08-.55-.17-.55-.38 0-.27.01-1.13.01-2.2 0-.75-.25-1.23-.54-1.48 1.78-.2 3.65-.88 3.65-3.95 0-.88-.31-1.59-.82-2.15.08-.2.36-1.02-.08-2.12 0 0-.67-.22-2.2.82-.64-.18-1.32-.27-2-.27-.68 0-1.36.09-2 .27-1.53-1.03-2.2-.82-2.2-.82-.44 1.1-.16 1.92-.08 2.12-.51.56-.82 1.28-.82 2.15 0 3.06 1.86 3.75 3.64 3.95-.23.2-.44.55-.51 1.07-.46.21-1.61.55-2.33-.66-.15-.24-.6-.83-1.23-.82-.67.01-.27.38.01.53.34.19.73.9.82 1.13.16.45.68 1.31 2.69.94 0 .67.01 1.3.01 1.49 0 .21-.15.45-.55.38A7.995 7.995 0 0 1 0 8c0-4.42 3.58-8 8-8Z"
      />
    </svg>
  );
}

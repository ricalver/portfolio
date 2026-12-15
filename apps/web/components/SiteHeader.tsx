import Link from 'next/link';
import { site } from '@/lib/site';
import { NavLinks } from './NavLinks';

export function SiteHeader() {
  return (
    <header className="site-header">
      <div className="shell header-row">
        <Link href="/" className="wordmark" translate="no">
          {site.name}
        </Link>
        <nav aria-label="Main" className="site-nav">
          <NavLinks />
        </nav>
        <a href={site.repoUrl} className="source-link">
          Source on GitHub
        </a>
      </div>
    </header>
  );
}

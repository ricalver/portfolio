/**
 * Site header.
 *
 * @packageDocumentation
 */

import Link from 'next/link';
import { site } from '@/lib/site';
import { ColorPickers } from './ColorPickers';
import { HeaderHeight } from './HeaderHeight';
import { NavLinks } from './NavLinks';

/**
 * Header on every page: the name linking home, main navigation and the colour
 * pickers. The repo link lives in the footer.
 */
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
        <div className="header-tools">
          <ColorPickers />
        </div>
        <HeaderHeight />
      </div>
    </header>
  );
}

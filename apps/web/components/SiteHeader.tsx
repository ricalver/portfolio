/**
 * Site header.
 *
 * @packageDocumentation
 */

import Image from 'next/image';
import Link from 'next/link';
import { site } from '@/lib/site';
import { ColorPickers } from './ColorPickers';
import { NavLinks } from './NavLinks';

/**
 * Header on every page: the icon and name linking home, main navigation and the colour
 * pickers. The repo link lives in the footer.
 */
export function SiteHeader() {
  return (
    <header className="site-header">
      <div className="shell header-row">
        <Link href="/" className="wordmark" translate="no">
          {/* Decorative: the name beside it is the link text. */}
          <Image
            className="wordmark-icon"
            src="/icons/site-icon.png"
            alt=""
            width={32}
            height={32}
            priority
          />
          {site.name}
        </Link>
        <nav aria-label="Main" className="site-nav">
          <NavLinks />
        </nav>
        <div className="header-tools">
          <ColorPickers />
        </div>
      </div>
    </header>
  );
}

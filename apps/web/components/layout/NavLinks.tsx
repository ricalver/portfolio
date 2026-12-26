'use client';

/**
 * Main navigation links (client component, for the current path).
 *
 * @packageDocumentation
 */
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { nav } from '@/lib/site';

/**
 * The main navigation links. Marks the current page with `aria-current`; section links on
 * the home page are never marked, because a fragment is not a page.
 */
export function NavLinks() {
  const pathname = usePathname();
  return (
    <ul className="nav-list">
      {nav.map((item) => {
        const current = pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <li key={item.href}>
            <Link
              href={item.href}
              className={'underlined' in item ? 'nav-underlined' : undefined}
              aria-current={current ? 'page' : undefined}
            >
              {item.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Page not found',
};

export default function NotFound() {
  return (
    <div className="shell page">
      <header className="page-header">
        <h1>404 Not Found</h1>
        <p className="lede">There is no page at this address. It may have moved.</p>
      </header>
      <p className="actions">
        <Link href="/" className="button button-primary">
          Go to the home page
        </Link>
        <Link href="/contact" className="text-link">
          Tell me about a broken link
        </Link>
      </p>
    </div>
  );
}

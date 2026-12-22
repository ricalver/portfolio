/**
 * Unit tests for the root layout's head: no inline scripts, and a no-JavaScript fallback.
 *
 * @packageDocumentation
 */

import { renderToStaticMarkup } from 'react-dom/server';
import RootLayout from '@/app/layout';

vi.mock('next/navigation', () => ({ usePathname: () => '/' }));

function markup() {
  return renderToStaticMarkup(
    <RootLayout>
      <p>Page</p>
    </RootLayout>,
  );
}

describe('RootLayout', () => {
  // React never runs a <script> it renders on the client and logs a console error for it,
  // which the dev overlay showed on every page.
  it('renders no <script> element', () => {
    expect(markup()).not.toMatch(/<script\b/i);
  });

  it('stands scroll reveal blocks up when JavaScript is off', () => {
    expect(markup()).toMatch(/<noscript><style>\[data-reveal\][^<]*opacity: 1/);
  });
});

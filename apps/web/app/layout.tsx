/**
 * Root layout shared by every route.
 *
 * @packageDocumentation
 */

import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import '@fontsource-variable/schibsted-grotesk';
import '@fontsource/ibm-plex-mono/500.css';
import './globals.css';
import { SiteFooter } from '@/components/SiteFooter';
import { RevealOnScroll } from '@/components/RevealOnScroll';
import { SiteHeader } from '@/components/SiteHeader';
import { site } from '@/lib/site';

/** Runs in <head> before first paint. Kept tiny and free of user input. */
const inlineScript = [
  "var root = document.documentElement; root.classList.add('js');",
  "function smooth() { root.classList.add('smooth-scroll'); }",
  "addEventListener('pointerdown', smooth, { once: true });",
  "addEventListener('keydown', smooth, { once: true });",
].join(' ');

/** Default title, title template and description for every page. */
export const metadata: Metadata = {
  metadataBase: new URL(`https://${site.domain}`),
  title: {
    default: `${site.name}, QA automation engineer`,
    template: `%s | ${site.name}`,
  },
  description:
    'Senior QA automation engineer with 14 years testing SIP, WebRTC, IVR and CDN platforms. Portfolio, experience and a public test suite.',
};

/** Colour scheme support and the browser UI colour for light and dark mode. */
export const viewport: Viewport = {
  colorScheme: 'light dark',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f4f6f9' },
    { media: '(prefers-color-scheme: dark)', color: '#0d141c' },
  ],
};

/**
 * The shell around every page: skip link, header, main content, footer and the scroll reveal.
 *
 * @param props - `children` is the page being rendered.
 */
export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    // The inline script adds `js` to <html> before first paint, so blocks start lying down only
    // when JavaScript is there to stand them up. It also turns on smooth scrolling at the
    // visitor's first click, tap or key press (see globals.css). suppressHydrationWarning covers
    // both classes.
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: inlineScript }} />
      </head>
      <body>
        <a href="#main" className="skip-link">
          Skip to content
        </a>
        <SiteHeader />
        <main id="main" tabIndex={-1}>
          {children}
        </main>
        <SiteFooter />
        <RevealOnScroll />
      </body>
    </html>
  );
}

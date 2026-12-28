/**
 * Root layout shared by every route.
 *
 * @packageDocumentation
 */

import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import '@fontsource-variable/schibsted-grotesk';
import '@fontsource/ibm-plex-mono/500.css';
import './styles.css';
import { SiteFooter } from '@/components/layout/SiteFooter';
import { RevealOnScroll } from '@/components/layout/RevealOnScroll';
import { SiteHeader } from '@/components/layout/SiteHeader';
import { SmoothScrollAfterInput } from '@/components/layout/SmoothScrollAfterInput';
import { SitePhoneLoader } from '@/components/features/phone/SitePhoneLoader';
import { sharedOpenGraph } from '@/lib/open-graph';
import { site } from '@/lib/site';
import { phoneBridgeHost } from '@/lib/voice/bridge';

/**
 * Shown only when JavaScript is off: stands every scroll reveal block up, since no script
 * will, opens collapsed content (`data-collapsed`) and leaves out buttons that need a script
 * (`data-needs-script`). This replaces an inline script that marked <html> when JavaScript was on; React does
 * not run `<script>` elements it renders and warns about them.
 */
const noScriptStyle =
  '<style>[data-reveal] { --reveal-progress: 1 !important; opacity: 1 !important; transform: none !important; } [data-collapsed] { grid-template-rows: 1fr !important; visibility: visible !important; } [data-needs-script] { display: none !important; }</style>';

/** Default title, title template and description for every page. */
export const metadata: Metadata = {
  metadataBase: new URL(`https://${site.domain}`),
  title: {
    default: `${site.name}, Senior QA Automation Engineer`,
    template: `%s | ${site.name}`,
  },
  description:
    'Senior QA Automation Engineer with 14 years testing SIP, WebRTC, IVR and CDN platforms. Portfolio, experience and a public test suite.',
  // Link previews. Each page's own title and description fill the rest; the image is
  // opengraph-image.png beside this file.
  openGraph: sharedOpenGraph,
};

/** Color scheme support and the browser UI color for light and dark mode. */
export const viewport: Viewport = {
  colorScheme: 'light dark',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#141e29' },
  ],
};

/**
 * The shell around every page: skip link, header, main content, footer, the scroll reveal and,
 * where voice is on, the phone widget.
 *
 * @param props - `children` is the page being rendered.
 */
export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  // Read when the layout renders: at build time for static pages, so production builds without
  // VOICE_ENABLED have no phone (M3 turns it on).
  const bridgeHost = phoneBridgeHost();
  return (
    // RevealOnScroll and SmoothScrollAfterInput add classes to <html> after hydration;
    // suppressHydrationWarning covers them.
    <html lang="en" data-scroll-behavior="smooth" suppressHydrationWarning>
      <head>
        <noscript dangerouslySetInnerHTML={{ __html: noScriptStyle }} />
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
        <SmoothScrollAfterInput />
        {bridgeHost === undefined ? null : <SitePhoneLoader bridgeHost={bridgeHost} />}
      </body>
    </html>
  );
}

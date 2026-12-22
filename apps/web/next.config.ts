import type { NextConfig } from 'next';
import { securityHeaders } from './lib/security-headers';

const nextConfig: NextConfig = {
  // Standalone output gives a small self-contained server for the container image.
  output: 'standalone',
  poweredByHeader: false,
  // Type-check app code only; tests are checked by `pnpm typecheck` and need files outside apps/web.
  typescript: { tsconfigPath: 'tsconfig.build.json' },
  reactStrictMode: true,
  experimental: {
    // The no-JavaScript contact form posts through a server action; hold it to the same
    // 32 KB body limit as /api/contact instead of Next's 1 MB default.
    serverActions: { bodySizeLimit: '32kb' },
  },
  images: {
    // The profile photo comes from GitHub (ADR 0009). The server fetches and resizes it, so
    // visitors' browsers only talk to this site. Only this one account's avatar is allowed, at
    // the one size the site asks for (site.photoUrl): with no `search`, any query would pass,
    // and each made-up one would be fetched, resized and cached again.
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'avatars.githubusercontent.com',
        pathname: '/u/26770808',
        search: '?s=480',
      },
    ],
    // Re-fetch at most hourly, so a new GitHub photo shows within the hour.
    minimumCacheTTL: 3600,
    // The only optimized image is the 112px photo, drawn at 1x and 2x, so the image service
    // offers just those two widths at one quality. Next's defaults allow widths up to 3840px,
    // which lets anyone make the small host resize on demand for sizes the site never shows.
    imageSizes: [128],
    deviceSizes: [256],
    qualities: [75],
    // No files from public/ go through the optimizer (Next still adds its static media folders).
    localPatterns: [],
  },
  // Fixed headers, set here rather than in proxy.ts, so the pages stay static and cached.
  async headers() {
    return [
      {
        source: '/:path*',
        headers: securityHeaders(process.env.NODE_ENV, process.env.VOICE_BRIDGE_URL),
      },
    ];
  },
  // Experience and Projects moved onto the home page; keep old links working.
  async redirects() {
    return [
      { source: '/experience', destination: '/#experience', permanent: false },
      { source: '/projects', destination: '/#projects', permanent: false },
    ];
  },
};

export default nextConfig;

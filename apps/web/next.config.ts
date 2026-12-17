import type { NextConfig } from 'next';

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
    // visitors' browsers only talk to this site. Only this one account's avatar is allowed.
    remotePatterns: [
      { protocol: 'https', hostname: 'avatars.githubusercontent.com', pathname: '/u/26770808' },
    ],
    // Re-fetch at most hourly, so a new GitHub photo shows within the hour.
    minimumCacheTTL: 3600,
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

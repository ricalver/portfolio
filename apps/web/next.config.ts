import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Standalone output gives a small self-contained server for the container image.
  output: 'standalone',
  poweredByHeader: false,
  reactStrictMode: true,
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

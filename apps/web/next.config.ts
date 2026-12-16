import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Standalone output gives a small self-contained server for the container image.
  output: 'standalone',
  poweredByHeader: false,
  reactStrictMode: true,
  // Experience and Projects moved onto the home page; keep old links working.
  async redirects() {
    return [
      { source: '/experience', destination: '/#experience', permanent: false },
      { source: '/projects', destination: '/#projects', permanent: false },
    ];
  },
};

export default nextConfig;

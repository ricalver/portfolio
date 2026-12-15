import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Standalone output gives a small self-contained server for the container image.
  output: 'standalone',
  poweredByHeader: false,
  reactStrictMode: true,
};

export default nextConfig;

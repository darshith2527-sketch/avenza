import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // The postgres driver uses Node APIs; keep it out of the client bundle.
  serverExternalPackages: ['postgres'],
};

export default nextConfig;

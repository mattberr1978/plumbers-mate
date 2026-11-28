import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  serverExternalPackages: ['@electric-sql/pglite'],
  experimental: {
    // Customers upload up to 6 photos of up to 10MB each.
    serverActions: { bodySizeLimit: '70mb' },
  },
};

export default nextConfig;

import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Lets the end-to-end tests run their own dev server alongside a normal one.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  serverExternalPackages: ['@electric-sql/pglite', 'pdfkit'],
  experimental: {
    // Customers upload up to 6 photos of up to 10MB each.
    serverActions: { bodySizeLimit: '70mb' },
  },
};

export default nextConfig;

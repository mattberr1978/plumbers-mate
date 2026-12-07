import type { NextConfig } from 'next';
import { securityHeaders } from './src/lib/security-headers';

const nextConfig: NextConfig = {
  // Lets the end-to-end tests run their own dev server alongside a normal one.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  // pdfjs-dist (L3: reading works-order PDFs) loads its worker file at run time, so it can't be bundled.
  serverExternalPackages: ['@electric-sql/pglite', 'pdfkit', 'pdfjs-dist'],
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders(process.env.NODE_ENV !== 'production') }];
  },
  experimental: {
    // Customers upload up to 6 photos of up to 10MB each.
    serverActions: { bodySizeLimit: '70mb' },
  },
};

export default nextConfig;

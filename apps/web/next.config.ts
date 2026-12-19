import type { NextConfig } from 'next';
import { resolve } from 'node:path';

const apiOrigin = process.env.API_ORIGIN ?? 'http://127.0.0.1:4000';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // The browser-test copy builds in its own folder, so it never disturbs the running dashboard.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  poweredByHeader: false,
  // Shared code is TypeScript source; only browser-safe entry points are imported.
  transpilePackages: ['@aisos/core', '@aisos/design'],
  // Monorepo root (apps/web -> ../..). Stops Next.js from picking up unrelated lockfiles higher up.
  outputFileTracingRoot: resolve(process.cwd(), '../..'),
  // The browser only talks to this origin; /api/* is proxied to the Fastify API so cookies stay first-party.
  async rewrites() {
    return [
      { source: '/api/:path*', destination: `${apiOrigin}/:path*` },
      { source: '/media-files/:path*', destination: `${apiOrigin}/media-files/:path*` },
    ];
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
    ];
  },
};

export default nextConfig;

import type { NextConfig } from "next";
import path from "node:path";

const isDev = process.env.NODE_ENV !== 'production';

const nextConfig: NextConfig = {
  distDir: process.env.NEXT_DIST_DIR || '.next',
  // Defined here so the flag is always replaced with a literal in the client bundle.
  // Reading it at runtime in browser code leaves it undefined even when the build env sets it.
  env: {
    NEXT_PUBLIC_GOOGLE_AUTH_ENABLED: process.env.NEXT_PUBLIC_GOOGLE_AUTH_ENABLED ?? 'false',
    NEXT_PUBLIC_TURNSTILE_SITE_KEY: process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? (isDev ? '' : '0x4AAAAAAHOHPMwVW-tvLGq-'),
  },
  async headers() {
    return [
      // Only cache content-hashed static bundles forever in production; in dev mode
      // immutable caching causes stale Turbopack chunks and "module factory is not available" errors.
      ...(!isDev
        ? [
            {
              source: '/_next/static/:path*',
              headers: [
                { key: 'Cache-Control', value: 'public, max-age=31536000, immutable' },
              ],
            },
          ]
        : []),
      {
        // Never serve stale cached HTML across Cloudflare deployments: stale HTML
        // references old hashed /_next/static/chunks/*.css files that 404 after a deploy,
        // causing an unstyled page on mobile until the user refreshes.
        source: '/((?!_next/static|_next/image|wasm|favicon|icon|apple-icon|manifest|robots|sitemap|llms).*)',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=0, must-revalidate' },
        ],
      },
      {
        // Harper's 20 MB WASM binary exceeds Chrome's incognito/in-memory HTTP cache
        // entry cap (~10-16 MB), causing net::ERR_CACHE_WRITE_FAILURE and aborting
        // WebAssembly.compileStreaming. Bypassing the HTTP cache avoids the abort.
        source: '/wasm/:path*',
        headers: [
          { key: 'Cache-Control', value: 'no-store' },
        ],
      },
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=63072000; includeSubDomains; preload',
          },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), geolocation=(), payment=(), usb=(), microphone=(self)',
          },
          {
            key: 'Content-Security-Policy',
            value: [
              "default-src 'self'",
              "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://static.cloudflareinsights.com https://challenges.cloudflare.com",
              "style-src 'self' 'unsafe-inline' https:",
              "img-src 'self' data: blob: https:",
              "font-src 'self' data: https:",
              `connect-src 'self' https: wss:${isDev ? ' http://localhost:9000 ws://127.0.0.1:8787 ws://localhost:8787' : ''}`,
              `media-src 'self' blob: https:${isDev ? ' http://localhost:9000' : ''}`,
              `frame-src 'self' blob: https:${isDev ? ' http://localhost:9000' : ''}`,
              "worker-src 'self' blob:",
              "object-src 'none'",
              "base-uri 'self'",
              "form-action 'self'",
              "frame-ancestors 'self'",
            ].join('; '),
          },
        ],
      },
    ];
  },
  async redirects() {
    // One canonical host, so session cookies and the OAuth callback always match.
    return [
      { source: '/:path*', has: [{ type: 'host', value: 'incantly.xyz' }], destination: 'https://www.incantly.xyz/:path*', permanent: true },
    ];
  },
  async rewrites() {
    const backend = process.env.AUTH_BACKEND_URL ?? 'http://localhost:3002';
    return [
      { source: '/api/auth/:path*', destination: `${backend}/api/auth/:path*` },
      // Same-origin product API: cookies and Origin pass through unchanged. Presigned storage URLs are never proxied.
      { source: '/v1/:path*', destination: `${backend}/v1/:path*` },
    ];
  },
  transpilePackages: ['@incantly/canvas-core', '@incantly/canvas-react', 'three', 'gsap'],
  // The project is its own root: tracing outside it nests the standalone output and breaks OpenNext.
  turbopack: { root: path.resolve(process.cwd()) },
};

export default nextConfig;

const { VIEWER_CACHE_CONTROL, VIEWER_NO_STORE_SOURCES } = require('./lib/http/viewerNoStoreSources');

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  webpack: (config) => {
    config.resolve.fallback = {
      ...config.resolve.fallback,
      'pino-pretty': false,
    };
    return config;
  },
  experimental: {
    serverComponentsExternalPackages: [
      '@pump-fun/pump-sdk',
      '@coral-xyz/anchor',
      '@pump-fun/pump-swap-sdk',
    ],
  },
  async headers() {
    const cacheControl = [{ key: 'Cache-Control', value: VIEWER_CACHE_CONTROL }];
    return VIEWER_NO_STORE_SOURCES.map((source) => ({
      source,
      headers: cacheControl,
    }));
  },
  async rewrites() {
    // Firebase option 3: proxy the sign-in helper so the browser stays on
    // this app's domain. A redirect would break the handler. Query strings
    // pass through. There is no middleware or trailing-slash redirect.
    return [
      {
        source: '/__/auth/:path*',
        destination: 'https://stream-prod-864df.firebaseapp.com/__/auth/:path*',
      },
      {
        source: '/__/firebase/:path*',
        destination: 'https://stream-prod-864df.firebaseapp.com/__/firebase/:path*',
      },
    ];
  },
  async redirects() {
    return [
      {
        source: '/investors',
        destination: '/investing',
        permanent: true,
      },
      {
        source: '/songs/:id/fork',
        destination: '/songs/:id',
        permanent: false,
      },
      {
        source: '/songs/:id/remix',
        destination: '/songs/:id',
        permanent: false,
      },
      {
        // Retired file-based OG route; keep old crawler URLs on the brand asset.
        source: '/opengraph-image',
        destination: '/og-image.png',
        permanent: true,
      },
    ];
  },
  images: {
    domains: [
      'firebasestorage.googleapis.com',
      'lalals.s3.amazonaws.com',
      'lalals.s3.us-east-1.amazonaws.com',
      'lh3.googleusercontent.com',
      'fal.media',
      'v3.fal.media',
    ],
    remotePatterns: [
      { protocol: 'https', hostname: 'firebasestorage.googleapis.com' },
      { protocol: 'https', hostname: 'storage.googleapis.com' },
      { protocol: 'https', hostname: 'lalals.s3.amazonaws.com' },
      { protocol: 'https', hostname: 'lalals.s3.us-east-1.amazonaws.com' },
      { protocol: 'https', hostname: 'lh3.googleusercontent.com' },
      { protocol: 'https', hostname: 'fal.media' },
      { protocol: 'https', hostname: '*.fal.media' },
    ],
  },
}

module.exports = nextConfig


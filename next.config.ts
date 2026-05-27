
import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  /* config options here */
  typescript: {
    ignoreBuildErrors: true,
  },
  eslint: {
    ignoreDuringBuilds: true,
  },
  // Allow cross-origin dev requests from Codespaces / GitHub.dev forwarded hosts.
  allowedDevOrigins: [
    'localhost:9002',
    'localhost',
    '*.app.github.dev',
    '*.github.dev',
    '*.githubpreview.dev',
    ...(process.env.ALLOWED_DEV_ORIGINS?.split(',').map((s) => s.trim()).filter(Boolean) ?? []),
  ],
  // Vercel default timeout for serverless functions is 10s.
  // Slip OCR analysis can take 15-30s (3 retries + AI calls).
  // Set to 60s so free-text fallback has time to complete.
  serverExternalPackages: [],
  experimental: {
    serverActions: {
      bodySizeLimit: '10mb', // allow large image base64 payloads
      // Allow Server Actions to be invoked from the Codespaces forwarded
      // domain (e.g. https://<name>-9002.app.github.dev) as well as any
      // additional origin supplied via the `ALLOWED_DEV_ORIGINS` env var.
      allowedOrigins: [
        'localhost:9002',
        'localhost',
        '127.0.0.1:9002',
        '127.0.0.1',
        // GitHub Codespaces forwarded domains
        '*.app.github.dev:443',
        '*.app.github.dev',
        '*.github.dev:443',
        '*.github.dev',
        '*.githubpreview.dev:443',
        '*.githubpreview.dev',
        // Firebase App Hosting default domain
        '*.web.app',
        '*.firebaseapp.com',
        // Firebase App Hosting backend URLs (e.g. *--<project>.<region>.hosted.app)
        '*.hosted.app',
        '*.run.app',
        ...(process.env.ALLOWED_DEV_ORIGINS?.split(',').map((s) => s.trim()).filter(Boolean) ?? []),
      ],
    },
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          {
            key: 'Content-Security-Policy',
            value: "script-src 'self' 'unsafe-eval' 'unsafe-inline' *;",
          },
          {
            key: 'Permissions-Policy',
            value: 'clipboard-write=(self)',
          },
        ],
      },
    ];
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'placehold.co',
        port: '',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'images.unsplash.com',
        port: '',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'picsum.photos',
        port: '',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'firebasestorage.googleapis.com',
        port: '',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'storage.googleapis.com',
        port: '',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'i.pravatar.cc',
        port: '',
        pathname: '/**',
      },
    ],
  },
};

export default nextConfig;

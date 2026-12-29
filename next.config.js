/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'standalone',
  reactStrictMode: true,
  // Blocking metadata for every visitor (no streamed metadata). Next 15.5 streams <title>/<meta> for
  // non-bot browsers through Suspense boundaries, one of them inside the page container; React 19.3
  // reveals those on a throttled timer, and when that DOM swap lands mid-hydration the page root
  // fails to hydrate (React #418, round 2 QA M3: about 1 in 30 loads of /referensi on a phone).
  // Blocking metadata is fine for search engines too (Reference is indexed); the cost is that a page's
  // first byte waits for its generateMetadata.
  htmlLimitedBots: /.*/,
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'image.tmdb.org',
        pathname: '/t/p/**',
      },
    ],
  },
  // Private site (family and friends): ask search engines not to index ANY response, including /api and
  // images, which the middleware matcher skips. Set here (not in middleware) so it covers everything.
  async headers() {
    return [{ source: '/:path*', headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow, noarchive' }] }];
  },
  // Next 15: these two options moved out of `experimental`
  serverExternalPackages: ['@prisma/client', 'prisma', 'web-push'],
  // web-push uses a dynamic require pattern (setVapidDetails is lazy) that
  // Next.js tracing can miss — force include the full dep graph in standalone.
  outputFileTracingIncludes: {
    '/api/**/*': ['./node_modules/web-push/**/*'],
  },
};

module.exports = nextConfig;

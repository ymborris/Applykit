import type { NextConfig } from 'next';

// Cloudflare staging (OpenNext) dev-mode bindings. The initialiser only runs
// while `next dev` is executing; `next build` on Netlify, locally, and inside
// the OpenNext Cloudflare build itself never invokes it, so the Netlify
// production build is byte-for-byte unaffected. See docs/CLOUDFLARE_STAGING.md.
if (process.env.NODE_ENV === 'development') {
  void import('@opennextjs/cloudflare').then((module) => {
    module.initOpenNextCloudflareForDev();
  }).catch(() => {
    // Staging bindings are optional for local development; app behaviour
    // never depends on Cloudflare-specific context.
  });
}

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Arena previews use https://{port}-{sandboxId}.e2b.app.
  allowedDevOrigins: ['*.e2b.app'],
  async redirects() {
    return [
      // The standalone Translate PDF tool was retired; every legacy URL
      // continues from the unified Translate & Text hub.
      { source: '/pdf/translate', destination: '/translate', permanent: true },
    ];
  },
};

export default nextConfig;

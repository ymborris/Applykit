import type { NextConfig } from 'next';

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

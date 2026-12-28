import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Arena previews use https://{port}-{sandboxId}.e2b.app.
  allowedDevOrigins: ['*.e2b.app'],
};

export default nextConfig;

import type { NextConfig } from 'next';
// basePath задаёт Webflow Cloud из mount path (/kabinet)
const nextConfig: NextConfig = { output: 'standalone', reactStrictMode: true };
export default nextConfig;

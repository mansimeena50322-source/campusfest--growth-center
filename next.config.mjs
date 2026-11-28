/** @type {import('next').NextConfig} */
const nextConfig = {
  // postgres.js must run in the Node.js runtime, not bundled for the edge.
  serverExternalPackages: ["postgres"],
};

export default nextConfig;

import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Advertising moved to Ads Manager, its own site. Old links to the page still work.
  redirects: async () => [
    { source: "/advertise", destination: process.env.NEXT_PUBLIC_ADS_MANAGER_URL || "/contact", permanent: false },
  ],
  eslint: {
    ignoreDuringBuilds: true,
  },
  typescript: {
    ignoreBuildErrors: true,
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "res.cloudinary.com",
        pathname: "/**",
      },
    ],
  },
};

export default nextConfig;

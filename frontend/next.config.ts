import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "upload.wikimedia.org",
      },
      {
        protocol: "https",
        hostname: "escudosfc.com.br",
      },
      {
        protocol: "https",
        hostname: "brazucagol-clubs-logo-test.s3.us-east-1.amazonaws.com",
      },
    ],
  },
};

export default nextConfig;

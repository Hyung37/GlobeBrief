import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // cacheComponents is left off on purpose: all data reads are request-time via Route Handlers (ADR 0002).
  experimental: {
    agentUpgrade: "security",
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [{ source: "/api/me/:path*", headers: [{ key: "Cache-Control", value: "private, no-store" }] }];
  },
};

export default nextConfig;

// ABOUTME: Configures Next.js with standalone output for lightweight Docker deployment.
// ABOUTME: Preserves Turbopack CSS loader rules for Tailwind CSS v4.
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;

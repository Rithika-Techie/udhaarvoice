// ABOUTME: Configures Next.js standalone output and webpack aliases for browser ONNX inference.
// ABOUTME: Excludes Node-only native modules when bundling @huggingface/transformers.
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  turbopack: {},
  webpack: (config) => {
    config.resolve.alias = {
      ...config.resolve.alias,
      sharp$: false,
      "onnxruntime-node$": false,
    };
    return config;
  },
};

export default nextConfig;

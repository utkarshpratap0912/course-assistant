import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // pino loads its transports in worker threads; let Node resolve it instead of the bundler.
  serverExternalPackages: ["pino", "pino-pretty"],
  devIndicators: false,
  turbopack: {
    root: __dirname,
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;

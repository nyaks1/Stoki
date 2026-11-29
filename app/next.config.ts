import type { NextConfig } from "next";
import path from "node:path";

const repoRoot = path.join(process.cwd(), "..");
const sdkSource = path.join(repoRoot, "sdk", "src", "index.ts");

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // The SDK lives outside app/, so the bundler's root has to be the repo.
  outputFileTracingRoot: repoRoot,
  turbopack: {
    root: repoRoot,
    // Consume the workspace SDK from source. `file:../sdk` installs a symlink
    // outside the app root, and building to `dist/` first only adds a
    // stale-copy step.
    resolveAlias: { "@stoki/sdk": sdkSource },
  },
  webpack: (config) => {
    config.resolve.alias = { ...config.resolve.alias, "@stoki/sdk": sdkSource };
    return config;
  },
};

export default nextConfig;

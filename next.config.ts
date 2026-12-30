import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Saving a section accepts up to 2 MB of edits; the default is 1 MB.
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
};

export default nextConfig;

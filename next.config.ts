import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Saving a section accepts up to 2 MB of edits; the default is 1 MB.
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
  // pdfkit reads files that sit beside its own code, so it must not be bundled.
  serverExternalPackages: ["pdfkit"],
  // The viva package reads its fonts from disk while the app runs.
  outputFileTracingIncludes: { "/projects/*/viva/package": ["./src/assets/fonts/*"] },
};

export default nextConfig;

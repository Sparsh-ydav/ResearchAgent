import type { NextConfig } from "next";

const { VERCEL_ENV, VERCEL_URL, VERCEL_PROJECT_PRODUCTION_URL } = process.env;

/** On Vercel the site's own address is known, so it only needs setting for a custom domain. */
const siteUrl =
  process.env.NEXT_PUBLIC_SITE_URL ||
  (VERCEL_ENV === "production" && VERCEL_PROJECT_PRODUCTION_URL ? `https://${VERCEL_PROJECT_PRODUCTION_URL}` : VERCEL_URL ? `https://${VERCEL_URL}` : undefined);

// These values are copied into the site while it builds. Better a failed build than a broken site.
if (VERCEL_ENV) {
  const missing = ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"].filter((name) => !process.env[name]);
  if (missing.length) throw new Error(`Set ${missing.join(" and ")} in Vercel → Settings → Environment Variables, then redeploy.`);
  if (/localhost|127\.0\.0\.1/.test(`${siteUrl} ${process.env.NEXT_PUBLIC_SUPABASE_URL}`)) {
    throw new Error("NEXT_PUBLIC_SITE_URL or NEXT_PUBLIC_SUPABASE_URL points at localhost. Set the real address in Vercel, then redeploy.");
  }
}

const dev = process.env.NODE_ENV === "development";
const supabase = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const policy = [
  "default-src 'self'",
  // Next.js starts each page with small inline scripts.
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  `connect-src 'self' ${supabase} ${supabase.replace(/^http/, "ws")}${dev ? " ws:" : ""}`,
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const nextConfig: NextConfig = {
  env: siteUrl ? { NEXT_PUBLIC_SITE_URL: siteUrl } : {},
  poweredByHeader: false,
  // Saving a section accepts up to 2 MB of edits; the default is 1 MB.
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
  // pdfkit reads files that sit beside its own code, so it must not be bundled.
  serverExternalPackages: ["pdfkit"],
  // The viva package reads its fonts from disk while the app runs.
  outputFileTracingIncludes: { "/projects/*/viva/package": ["./src/assets/fonts/*"], "/projects/*/download": ["./src/assets/fonts/*"] },
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        { key: "Content-Security-Policy", value: policy },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ...(siteUrl?.startsWith("https://") ? [{ key: "Strict-Transport-Security", value: "max-age=31536000" }] : []),
      ],
    },
  ],
};

export default nextConfig;

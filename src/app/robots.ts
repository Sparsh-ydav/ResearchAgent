import type { MetadataRoute } from "next";
import { publicEnv } from "@/lib/env";

/** Search engines get the pages anyone can read; everything else is private or opens an account. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: ["/$", "/about", "/help", "/privacy", "/terms", "/contact"],
      disallow: ["/projects", "/practice", "/people", "/account", "/invite", "/login", "/guest", "/auth", "/api"],
    },
    sitemap: `${publicEnv.siteUrl()}/sitemap.xml`,
  };
}

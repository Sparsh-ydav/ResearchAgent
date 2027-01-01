import type { MetadataRoute } from "next";
import { publicEnv } from "@/lib/env";

/** The pages anyone can read, the same ones that robots.ts allows. */
export default function sitemap(): MetadataRoute.Sitemap {
  return ["/", "/about", "/help", "/privacy", "/terms", "/contact"].map((path) => ({ url: `${publicEnv.siteUrl()}${path}` }));
}

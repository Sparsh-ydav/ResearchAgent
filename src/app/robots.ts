import type { MetadataRoute } from "next";

/** Search engines get the front page; everything else is private or opens an account. */
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: ["/$", "/privacy"], disallow: ["/projects", "/invite", "/login", "/guest", "/auth", "/api"] } };
}

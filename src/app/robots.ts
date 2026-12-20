import type { MetadataRoute } from "next";
import { getAppUrl } from "@/domain/app-url";

const BASE_URL = getAppUrl();

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/workspace", "/privacy", "/terms", "/cookies", "/disclaimer"],
        disallow: ["/api/"],
      },
    ],
    sitemap: `${BASE_URL}/sitemap.xml`,
  };
}

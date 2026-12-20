import type { MetadataRoute } from "next";
import { getAppUrl } from "@/domain/app-url";

const BASE_URL = getAppUrl();

const ALLOWED_PATHS = [
  "/",
  "/workspace",
  "/privacy",
  "/terms",
  "/cookies",
  "/disclaimer",
  "/llms.txt",
];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: ALLOWED_PATHS,
        disallow: ["/api/"],
      },
      {
        userAgent: [
          "GPTBot",
          "OAI-SearchBot",
          "ChatGPT-User",
          "ClaudeBot",
          "PerplexityBot",
          "Google-Extended",
          "Applebot-Extended",
          "Bingbot",
          "Googlebot",
        ],
        allow: ALLOWED_PATHS,
        disallow: ["/api/"],
      },
    ],
    sitemap: `${BASE_URL}/sitemap.xml`,
    host: BASE_URL,
  };
}

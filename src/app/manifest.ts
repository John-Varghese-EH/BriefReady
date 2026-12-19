import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "BriefReady: Evidence-First Project Brief Compiler",
    short_name: "BriefReady",
    description:
      "Compile raw client messages into quote-grounded project briefs, ambiguity audits, readiness scores, and prioritized client questions.",
    start_url: "/workspace",
    display: "standalone",
    background_color: "#F9F8F6",
    theme_color: "#111111",
    orientation: "portrait-primary",
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any",
      },
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "maskable",
      },
    ],
  };
}

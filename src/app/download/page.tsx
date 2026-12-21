import type { Metadata } from "next";
import { DownloadCenter } from "@/components/DownloadCenter";
import { GitHubStarPill } from "@/components/GitHubStarPill";
import { LandingNavbar } from "@/components/LandingNavbar";
import { SiteFooter } from "@/components/SiteFooter";

export const metadata: Metadata = {
  title: "Download",
  description:
    "Install the BriefReady browser extension for Microsoft Edge, Firefox, Opera, and Chromium browsers, or install BriefReady as a standalone web app.",
  alternates: {
    canonical: "/download",
  },
};

export default function DownloadPage() {
  return (
    <div className="relative min-h-screen overflow-x-clip bg-canvas text-ink">
      {/* Full-bleed atmospheric tint + film grain sitting behind the navbar */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[620px] overflow-hidden"
        style={{
          maskImage: "linear-gradient(to bottom, black 44%, transparent 100%)",
          WebkitMaskImage:
            "linear-gradient(to bottom, black 44%, transparent 100%)",
        }}
      >
        <div className="h-full w-full bg-[radial-gradient(52%_58%_at_16%_14%,rgba(16,185,129,0.11),transparent_72%),radial-gradient(48%_52%_at_84%_18%,rgba(59,130,246,0.09),transparent_72%),radial-gradient(40%_44%_at_56%_4%,rgba(249,115,22,0.06),transparent_70%)] [[data-theme=dark]_&]:bg-[radial-gradient(52%_58%_at_16%_14%,rgba(16,185,129,0.13),transparent_72%),radial-gradient(48%_52%_at_84%_18%,rgba(96,165,250,0.11),transparent_72%),radial-gradient(40%_44%_at_56%_4%,rgba(249,115,22,0.07),transparent_70%)]" />
        <svg
          className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.035] mix-blend-multiply [[data-theme=dark]_&]:opacity-[0.05] [[data-theme=dark]_&]:mix-blend-screen"
          aria-hidden="true"
        >
          <filter id="dl-grain">
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.85"
              numOctaves="3"
              stitchTiles="stitch"
            />
          </filter>
          <rect width="100%" height="100%" filter="url(#dl-grain)" />
        </svg>
      </div>
      <LandingNavbar githubPill={<GitHubStarPill />} />
      <DownloadCenter />
      <SiteFooter githubPill={<GitHubStarPill />} />
    </div>
  );
}

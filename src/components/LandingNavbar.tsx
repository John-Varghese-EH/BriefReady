"use client";

import Link from "next/link";
import { type ReactNode, useEffect, useState } from "react";
import { BrandMark } from "./BrandMark";
import { ThemeSwitcher } from "./ThemeSwitcher";
import { WorkspaceLink } from "./WorkspaceTransition";

export function LandingNavbar({ githubPill }: { githubPill: ReactNode }) {
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 24);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <div
      className={`sticky z-30 mx-auto transition-[max-width,padding,top] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
        scrolled ? "top-3 max-w-4xl px-3 sm:px-4" : "top-0 max-w-6xl px-4 sm:px-6"
      }`}
    >
      <header
        className={`flex w-full items-center justify-between gap-2 transition-[background-color,border-color,box-shadow,border-radius,padding] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          scrolled
            ? "rounded-2xl border border-hairline/90 bg-surface/85 p-2 shadow-[0_12px_36px_-10px_rgba(0,0,0,0.14)] backdrop-blur-md squircle-card"
            : "border border-transparent bg-transparent px-1 py-4 sm:px-2"
        }`}
      >
        <Link
          href="/"
          className="flex min-w-0 shrink-0 items-center gap-2 text-[15px] font-semibold tracking-tight text-ink sm:gap-2.5 focus-visible:ring-2 focus-visible:ring-accent"
        >
          <BrandMark size={28} />
          <span>BriefReady</span>
        </Link>

        <div className="flex min-w-0 shrink-0 items-center gap-1.5 sm:gap-2.5">
          {githubPill}
          <ThemeSwitcher />
          <WorkspaceLink
            href="/workspace"
            className="tactile-btn glass-cta inline-flex h-8 shrink-0 items-center rounded-lg bg-accent px-3 text-xs font-medium text-accent-ink hover:opacity-95 sm:px-3.5 focus-visible:ring-2 focus-visible:ring-accent"
          >
            <span className="sm:hidden">Open</span>
            <span className="hidden sm:inline">Open Workspace</span>
          </WorkspaceLink>
        </div>
      </header>
    </div>
  );
}

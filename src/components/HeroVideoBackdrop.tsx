"use client";

import { useEffect, useRef, useState } from "react";

interface HeroVideoBackdropProps {
  src: string;
}

interface NavigatorConnectionLike {
  saveData?: boolean;
  effectiveType?: string;
}

/**
 * Isolated GPU-composited hero video that defers network loading until after
 * first paint, skips downloading on Save-Data/slow-cellular connections, and
 * auto-pauses when scrolled out of view, hidden, or under reduced motion.
 */
export function HeroVideoBackdrop({ src }: HeroVideoBackdropProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [shouldLoadVideo, setShouldLoadVideo] = useState(false);

  useEffect(() => {
    const prefersReducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;
    if (prefersReducedMotion) return;

    const conn = (
      navigator as Navigator & { connection?: NavigatorConnectionLike }
    ).connection;
    if (
      conn?.saveData ||
      conn?.effectiveType === "slow-2g" ||
      conn?.effectiveType === "2g" ||
      conn?.effectiveType === "3g"
    ) {
      return;
    }

    // On small mobile screens, defer ambient video so hero text paints first cleanly
    const delayMs = window.innerWidth < 640 ? 900 : 250;
    const timer = window.setTimeout(() => {
      setShouldLoadVideo(true);
    }, delayMs);

    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!shouldLoadVideo) return;
    const video = videoRef.current;
    const container = containerRef.current;
    if (!video || !container) return;

    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    let inView = true;

    const syncPlayback = () => {
      if (media.matches || document.hidden || !inView) {
        if (!video.paused) video.pause();
        return;
      }
      if (video.paused) {
        const playPromise = video.play();
        if (playPromise && typeof playPromise.catch === "function") {
          playPromise.catch(() => {
            // Autoplay blocked by browser policy; keep static backdrop
          });
        }
      }
    };

    const observer =
      typeof IntersectionObserver !== "undefined"
        ? new IntersectionObserver(
            (entries) => {
              inView = entries.some((entry) => entry.isIntersecting);
              syncPlayback();
            },
            { threshold: 0.05 }
          )
        : null;

    observer?.observe(container);
    document.addEventListener("visibilitychange", syncPlayback);
    media.addEventListener("change", syncPlayback);
    syncPlayback();

    return () => {
      observer?.disconnect();
      document.removeEventListener("visibilitychange", syncPlayback);
      media.removeEventListener("change", syncPlayback);
    };
  }, [shouldLoadVideo]);

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 top-0 h-[460px] overflow-hidden bg-gradient-to-b from-subtle/70 via-canvas/40 to-transparent sm:h-[760px]"
      style={{
        maskImage: "linear-gradient(to bottom, black 82%, transparent 100%)",
        WebkitMaskImage:
          "linear-gradient(to bottom, black 82%, transparent 100%)",
        contain: "strict",
      }}
    >
      {shouldLoadVideo && (
        <video
          ref={videoRef}
          autoPlay
          muted
          loop
          playsInline
          preload="none"
          disablePictureInPicture
          className="h-full w-full transform-gpu object-cover object-top opacity-100 transition-opacity duration-500 sm:object-center [[data-theme=dark]_&]:opacity-35"
        >
          <source src={src} type="video/mp4" />
        </video>
      )}
    </div>
  );
}

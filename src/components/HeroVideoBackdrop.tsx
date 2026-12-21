"use client";

import { useEffect, useRef } from "react";

interface HeroVideoBackdropProps {
  src: string;
}

/**
 * Isolated GPU-composited hero video that automatically pauses when scrolled
 * out of view, when the tab is hidden, or when reduced motion is preferred.
 */
export function HeroVideoBackdrop({ src }: HeroVideoBackdropProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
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
            // Autoplay blocked by browser policy; keep static first frame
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
  }, []);

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 top-0 h-[460px] overflow-hidden sm:h-[760px]"
      style={{
        maskImage: "linear-gradient(to bottom, black 82%, transparent 100%)",
        WebkitMaskImage:
          "linear-gradient(to bottom, black 82%, transparent 100%)",
        contain: "strict",
      }}
    >
      <video
        ref={videoRef}
        autoPlay
        muted
        loop
        playsInline
        preload="metadata"
        disablePictureInPicture
        className="h-full w-full transform-gpu object-cover object-top opacity-100 sm:object-center [[data-theme=dark]_&]:opacity-35"
      >
        <source src={src} type="video/mp4" />
      </video>
    </div>
  );
}

"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  type ComponentProps,
  type CSSProperties,
  type MouseEvent,
  type ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { BrandMark } from "./BrandMark";
import { LogoPreloader } from "./LogoPreloader";

type TransitionPhase = "idle" | "entering" | "revealing";
type TransitionTarget = "workspace" | "home";

interface TransitionOrigin {
  xPct: number;
  yPct: number;
}

interface WorkspaceTransitionContextValue {
  phase: TransitionPhase;
  navigateWithGlass: (
    href: string,
    triggerEl?: HTMLElement | null
  ) => void;
  prefetchRoute: (href: string) => void;
}

const WorkspaceTransitionContext =
  createContext<WorkspaceTransitionContextValue | null>(null);

const HERO_VIDEO_URL =
  "https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20260319_015952_e1deeb12-8fb7-4071-a42a-60779fc64ab6.mp4";

const SKELETON_DWELL_MS = 120;
const HOME_DWELL_MS = 220;
const MIN_WORKSPACE_ENTER_MS = 320;
const MIN_HOME_ENTER_MS = 520;
const INITIAL_LOAD_DWELL_MS = 650;
const WORKSPACE_REVEAL_MS = 340;
const HOME_REVEAL_MS = 400;
const SAFETY_TIMEOUT_MS = 1600;

function extractTargetPathname(href: string): string {
  const hashSplit = href.split("#")[0] ?? href;
  const querySplit = hashSplit.split("?")[0] ?? hashSplit;
  return querySplit || "/";
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function WorkspaceSkeletonInsideGlass() {
  return (
    <div className="glass-lens-skeleton flex h-dvh w-full flex-col overflow-hidden text-ink">
      {/* Pixel-locked glassy header bar */}
      <div className="mx-auto w-full max-w-[1440px] shrink-0 px-3 pt-3 sm:px-6 sm:pt-4">
        <div className="glass-skeleton-tile w-full rounded-2xl shadow-[0_12px_36px_-10px_rgba(0,0,0,0.12)] [[data-theme=dark]_&]:shadow-[0_16px_40px_-10px_rgba(0,0,0,0.55)] squircle-card">
          <div className="flex w-full items-center justify-between gap-2 p-2">
            <div className="flex items-center gap-2 text-[15px] font-semibold tracking-tight text-ink">
              <BrandMark size={28} />
              <span>BriefReady</span>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2">
              <div className="glass-skeleton-bar hidden h-8 w-28 rounded-lg sm:block" />
              <div className="glass-skeleton-bar h-8 w-8 rounded-lg sm:w-36" />
              <div className="glass-skeleton-bar h-8 w-8 rounded-lg sm:w-20" />
              <div className="glass-skeleton-bar hidden h-8 w-24 rounded-lg md:block" />
              <div className="glass-skeleton-bar h-8 w-8 rounded-lg sm:w-24" />
              <div className="glass-skeleton-bar h-8 w-8 rounded-lg" />
            </div>
          </div>
        </div>
      </div>

      {/* Pixel-locked glassy 5/7 split grid */}
      <div className="mx-auto flex w-full max-w-[1440px] flex-1 min-h-0 flex-col overflow-hidden px-3 pb-3 pt-3 sm:px-6 sm:pb-4 sm:pt-4">
        <div className="grid flex-1 min-h-0 grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Left Pane Glass Skeleton: Client Source Message */}
          <div className="glass-skeleton-tile flex min-h-0 flex-col overflow-hidden rounded-[22px] squircle-card lg:col-span-5">
            <div className="glass-skeleton-divider flex items-center justify-between gap-3 border-b px-4 py-3">
              <div className="flex items-center gap-2">
                <div className="glass-skeleton-bar h-4 w-32 rounded-md" />
                <div className="glass-skeleton-bar h-5 w-16 rounded-full" />
              </div>
              <div className="glass-skeleton-bar h-6 w-20 rounded-full" />
            </div>

            <div className="flex-1 space-y-3 p-4 sm:p-5">
              <div className="glass-skeleton-bar h-3.5 w-11/12 rounded-md" />
              <div className="glass-skeleton-bar h-3.5 w-full rounded-md" />
              <div className="glass-skeleton-bar h-3.5 w-5/6 rounded-md" />
              <div className="glass-skeleton-bar h-3.5 w-9/12 rounded-md" />
              <div className="space-y-3 pt-2">
                <div className="glass-skeleton-bar h-3.5 w-full rounded-md" />
                <div className="glass-skeleton-bar h-3.5 w-4/5 rounded-md" />
                <div className="glass-skeleton-bar h-3.5 w-3/5 rounded-md" />
              </div>
              <div className="flex flex-wrap gap-2 pt-3">
                <div className="glass-skeleton-bar h-6 w-24 rounded-md" />
                <div className="glass-skeleton-bar h-6 w-28 rounded-md" />
                <div className="glass-skeleton-bar h-6 w-20 rounded-md" />
              </div>
            </div>

            <div className="glass-skeleton-divider flex items-center justify-between gap-2 border-t px-4 py-3">
              <div className="flex items-center gap-1.5">
                <div className="glass-skeleton-bar h-7 w-7 rounded-lg" />
                <div className="glass-skeleton-bar h-7 w-7 rounded-lg" />
                <div className="glass-skeleton-bar h-7 w-20 rounded-lg" />
              </div>
              <div className="glass-skeleton-bar h-8 w-28 rounded-lg" />
            </div>
          </div>

          {/* Right Pane Glass Skeleton: Audit & Compiled Brief */}
          <div className="glass-skeleton-tile hidden min-h-0 flex-col overflow-hidden rounded-[22px] squircle-card lg:col-span-7 lg:flex">
            <div className="glass-skeleton-divider border-b p-5">
              <div className="flex items-start justify-between gap-4">
                <div className="flex-1 space-y-2.5">
                  <div className="flex items-center gap-2">
                    <div className="glass-skeleton-bar h-5 w-44 rounded-md" />
                    <div className="glass-skeleton-bar h-5 w-24 rounded-md" />
                  </div>
                  <div className="glass-skeleton-bar h-3.5 w-4/5 rounded-md" />
                  <div className="flex items-center gap-2 pt-1">
                    <div className="glass-skeleton-bar h-7 w-32 rounded-lg" />
                    <div className="glass-skeleton-bar h-7 w-28 rounded-lg" />
                  </div>
                </div>
                <div className="glass-skeleton-subtile rounded-xl px-3.5 py-2.5">
                  <div className="glass-skeleton-bar h-5 w-24 rounded-md" />
                  <div className="ml-auto mt-1.5 glass-skeleton-bar h-2.5 w-16 rounded-md" />
                </div>
              </div>

              <div className="mt-4 grid grid-cols-3 gap-2">
                {Array.from({ length: 6 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="glass-skeleton-subtile rounded-xl px-3 py-2.5"
                  >
                    <div className="glass-skeleton-bar h-2.5 w-20 rounded-sm" />
                    <div className="mt-2 flex items-center justify-between">
                      <div className="glass-skeleton-bar h-3.5 w-10 rounded-sm" />
                      <div className="glass-skeleton-bar h-3 w-12 rounded-sm" />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex-1 space-y-3 overflow-hidden p-5">
              <div className="glass-skeleton-bar h-9 w-72 rounded-full" />

              {Array.from({ length: 3 }).map((_, idx) => (
                <div
                  key={idx}
                  className="glass-skeleton-subtile rounded-xl p-4"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="glass-skeleton-bar h-3.5 w-36 rounded-md" />
                    <div className="glass-skeleton-bar h-5 w-16 rounded-full" />
                  </div>
                  <div className="mt-2.5 glass-skeleton-bar h-3.5 w-11/12 rounded-md" />
                  <div className="mt-2 glass-skeleton-bar h-3 w-2/3 rounded-md" />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function WorkspaceTransitionProvider({
  children,
}: {
  children: ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [phase, setPhase] = useState<TransitionPhase>("entering");
  const [targetKind, setTargetKind] = useState<TransitionTarget>("home");
  const [isInitialBoot, setIsInitialBoot] = useState(true);
  const [origin, setOrigin] = useState<TransitionOrigin>({
    xPct: 50,
    yPct: 40,
  });

  const targetPathRef = useRef<string | null>(null);
  const targetKindRef = useRef<TransitionTarget>("home");
  const enterStartedAtRef = useRef<number>(0);
  const pushRafRef = useRef<number | null>(null);
  const dwellTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const revealTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const safetyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prefetchedRef = useRef<Set<string>>(new Set());

  const clearTimers = useCallback(() => {
    if (pushRafRef.current !== null && typeof cancelAnimationFrame !== "undefined") {
      cancelAnimationFrame(pushRafRef.current);
      pushRafRef.current = null;
    }
    if (dwellTimerRef.current) {
      clearTimeout(dwellTimerRef.current);
      dwellTimerRef.current = null;
    }
    if (revealTimerRef.current) {
      clearTimeout(revealTimerRef.current);
      revealTimerRef.current = null;
    }
    if (safetyTimerRef.current) {
      clearTimeout(safetyTimerRef.current);
      safetyTimerRef.current = null;
    }
  }, []);

  const beginReveal = useCallback(() => {
    if (safetyTimerRef.current) {
      clearTimeout(safetyTimerRef.current);
      safetyTimerRef.current = null;
    }
    if (dwellTimerRef.current) {
      clearTimeout(dwellTimerRef.current);
      dwellTimerRef.current = null;
    }
    setPhase("revealing");
    if (revealTimerRef.current) clearTimeout(revealTimerRef.current);
    const duration =
      targetKindRef.current === "workspace" ? WORKSPACE_REVEAL_MS : HOME_REVEAL_MS;
    revealTimerRef.current = setTimeout(() => {
      revealTimerRef.current = null;
      targetPathRef.current = null;
      setIsInitialBoot(false);
      setPhase("idle");
    }, duration);
  }, []);

  useEffect(() => {
    if (prefersReducedMotion()) {
      const id = setTimeout(() => setPhase("idle"), 0);
      return () => clearTimeout(id);
    }
    enterStartedAtRef.current = performance.now();
    dwellTimerRef.current = setTimeout(() => {
      dwellTimerRef.current = null;
      beginReveal();
    }, INITIAL_LOAD_DWELL_MS);
    return clearTimers;
    // Run once on initial mount to smoothly reveal the initial preloader.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (
      phase === "entering" &&
      targetPathRef.current !== null &&
      pathname === targetPathRef.current
    ) {
      if (dwellTimerRef.current) clearTimeout(dwellTimerRef.current);
      const elapsed =
        typeof performance !== "undefined"
          ? Math.max(0, performance.now() - enterStartedAtRef.current)
          : 0;
      const minEnter =
        targetKindRef.current === "home"
          ? MIN_HOME_ENTER_MS
          : MIN_WORKSPACE_ENTER_MS;
      const baseDwell =
        targetKindRef.current === "home" ? HOME_DWELL_MS : SKELETON_DWELL_MS;
      const dwell = Math.max(baseDwell, minEnter - elapsed);
      dwellTimerRef.current = setTimeout(() => {
        dwellTimerRef.current = null;
        beginReveal();
      }, dwell);
    }
  }, [pathname, phase, beginReveal]);

  useEffect(() => {
    if (typeof document === "undefined") return;
    if (phase === "idle") {
      document.documentElement.removeAttribute("data-glass-transition");
      document.documentElement.removeAttribute("data-glass-target");
    } else {
      document.documentElement.setAttribute("data-glass-transition", phase);
      document.documentElement.setAttribute("data-glass-target", targetKind);
    }
    return () => {
      document.documentElement.removeAttribute("data-glass-transition");
      document.documentElement.removeAttribute("data-glass-target");
    };
  }, [phase, targetKind]);

  useEffect(() => clearTimers, [clearTimers]);

  const prefetchRoute = useCallback(
    (href: string) => {
      if (prefetchedRef.current.has(href)) return;
      prefetchedRef.current.add(href);
      try {
        router.prefetch(href);
      } catch {
        // Ignore prefetch errors in test/offline environments
      }
    },
    [router]
  );

  // Warm the counterpart route immediately so navigation feels instantaneous.
  useEffect(() => {
    const counterpart = pathname?.startsWith("/workspace") ? "/" : "/workspace";
    prefetchRoute(counterpart);
  }, [pathname, prefetchRoute]);

  const navigateWithGlass = useCallback(
    (href: string, triggerEl?: HTMLElement | null) => {
      const nextPath = extractTargetPathname(href);
      if (prefersReducedMotion() || nextPath === pathname) {
        router.push(href);
        return;
      }

      clearTimers();

      if (triggerEl && typeof window !== "undefined") {
        const rect = triggerEl.getBoundingClientRect();
        const vw = Math.max(window.innerWidth, 1);
        const vh = Math.max(window.innerHeight, 1);
        setOrigin({
          xPct: Math.min(92, Math.max(8, ((rect.left + rect.width / 2) / vw) * 100)),
          yPct: Math.min(92, Math.max(8, ((rect.top + rect.height / 2) / vh) * 100)),
        });
      } else {
        setOrigin({ xPct: 50, yPct: 42 });
      }

      const nextKind: TransitionTarget = nextPath.startsWith("/workspace")
        ? "workspace"
        : "home";
      targetKindRef.current = nextKind;
      setTargetKind(nextKind);
      targetPathRef.current = nextPath;
      setIsInitialBoot(false);
      enterStartedAtRef.current =
        typeof performance !== "undefined" ? performance.now() : 0;
      setPhase("entering");

      // Kick off route navigation on the next frame so the fetch runs in parallel
      // with the visual transition instead of waiting behind an artificial delay.
      if (typeof requestAnimationFrame !== "undefined") {
        pushRafRef.current = requestAnimationFrame(() => {
          pushRafRef.current = null;
          router.push(href);
        });
      } else {
        router.push(href);
      }

      safetyTimerRef.current = setTimeout(() => {
        safetyTimerRef.current = null;
        beginReveal();
      }, SAFETY_TIMEOUT_MS);
    },
    [pathname, router, clearTimers, beginReveal]
  );

  const value = useMemo<WorkspaceTransitionContextValue>(
    () => ({ phase, navigateWithGlass, prefetchRoute }),
    [phase, navigateWithGlass, prefetchRoute]
  );

  const stageStyle = useMemo(
    () =>
      ({
        "--glass-origin-x": `${origin.xPct.toFixed(1)}%`,
        "--glass-origin-y": `${origin.yPct.toFixed(1)}%`,
      }) as CSSProperties,
    [origin]
  );

  return (
    <WorkspaceTransitionContext.Provider value={value}>
      <div className="glass-page-stage">{children}</div>
      {phase !== "idle" && targetKind === "home" && (
        <div
          aria-hidden="true"
          data-phase={phase}
          data-boot={isInitialBoot ? "true" : undefined}
          className="home-iris-veil"
        >
          <div className="home-iris-veil__center">
            <LogoPreloader size={80} />
          </div>
        </div>
      )}
      {phase !== "idle" && targetKind === "workspace" && (
        <div
          aria-hidden="true"
          data-phase={phase}
          data-target={targetKind}
          style={stageStyle}
          className="glass-route-veil"
        >
          <div className="glass-route-veil__backdrop" />
          <div className="glass-route-veil__hero-hint" aria-hidden="true">
            <video
              src={HERO_VIDEO_URL}
              muted
              playsInline
              preload="auto"
              disablePictureInPicture
              className="glass-route-veil__hero-video"
            />
          </div>
          <div className="glass-route-veil__lens">
            <WorkspaceSkeletonInsideGlass />
            <div className="glass-route-veil__rim" />
            <div className="glass-route-veil__sheen" />
          </div>
        </div>
      )}
    </WorkspaceTransitionContext.Provider>
  );
}

export function useWorkspaceTransition() {
  return useContext(WorkspaceTransitionContext);
}

type WorkspaceLinkProps = Omit<ComponentProps<typeof Link>, "href"> & {
  href: string;
};

/**
 * Drop-in replacement for Next.js Link that prefetches on hover/focus and
 * triggers the button-origin liquid-glass morph + skeleton route transition.
 */
export function WorkspaceLink({
  href,
  onClick,
  onMouseEnter,
  onFocus,
  ...rest
}: WorkspaceLinkProps) {
  const ctx = useWorkspaceTransition();

  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event);
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      rest.target === "_blank"
    ) {
      return;
    }
    if (!ctx) return;
    event.preventDefault();
    ctx.navigateWithGlass(href, event.currentTarget);
  };

  return (
    <Link
      href={href}
      onClick={handleClick}
      onMouseEnter={(e) => {
        onMouseEnter?.(e);
        ctx?.prefetchRoute(href);
      }}
      onFocus={(e) => {
        onFocus?.(e);
        ctx?.prefetchRoute(href);
      }}
      {...rest}
    />
  );
}

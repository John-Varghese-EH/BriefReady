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

type TransitionPhase = "idle" | "entering" | "revealing";
type TransitionTarget = "workspace" | "home";

interface TransitionOrigin {
  xPct: number;
  yPct: number;
  dxPx: number;
  dyPx: number;
  scaleX: number;
  scaleY: number;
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

const ENTER_PUSH_DELAY_MS = 320;
const SKELETON_DWELL_MS = 170;
const REVEAL_DURATION_MS = 380;
const SAFETY_TIMEOUT_MS = 1500;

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
      {/* Pixel-locked glassy floating header bar */}
      <div className="mx-auto w-full max-w-[1440px] shrink-0 px-3 pt-2 sm:px-6 sm:pt-3">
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
      <div className="mx-auto flex w-full max-w-[1440px] flex-1 min-h-0 flex-col overflow-hidden px-2.5 pb-2.5 pt-2 sm:px-6 sm:pt-4 lg:pb-5">
        <div className="grid flex-1 min-h-0 grid-cols-1 gap-4 lg:grid-cols-12 lg:gap-5">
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

function HomeSkeletonInsideGlass() {
  return (
    <div className="glass-lens-skeleton mx-auto flex h-full w-full max-w-6xl flex-col px-4 pt-4 text-ink sm:px-6">
      <div className="glass-skeleton-tile flex items-center justify-between rounded-2xl px-3 py-2 squircle-card">
        <div className="flex items-center gap-2 text-[15px] font-semibold tracking-tight text-ink">
          <BrandMark size={28} />
          <span>BriefReady</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="glass-skeleton-bar hidden h-8 w-36 rounded-lg sm:block" />
          <div className="glass-skeleton-bar h-8 w-28 rounded-lg" />
        </div>
      </div>

      <div className="mx-auto mt-10 flex w-full max-w-2xl flex-col items-center space-y-3 sm:mt-16">
        <div className="glass-skeleton-bar h-10 w-5/6 rounded-xl sm:h-14" />
        <div className="glass-skeleton-bar h-10 w-2/3 rounded-xl sm:h-14" />
        <div className="mt-2 glass-skeleton-bar h-4 w-4/5 rounded-md" />
        <div className="mt-4 flex items-center gap-3">
          <div className="glass-skeleton-bar h-11 w-40 rounded-xl" />
          <div className="glass-skeleton-bar hidden h-11 w-44 rounded-xl md:block" />
        </div>
      </div>

      <div className="glass-skeleton-tile mt-10 w-full flex-1 rounded-t-[26px] border-b-0 p-4 squircle-card">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
          <div className="space-y-3 p-3 md:col-span-5">
            <div className="glass-skeleton-bar h-4 w-32 rounded-md" />
            <div className="glass-skeleton-bar h-3.5 w-full rounded-md" />
            <div className="glass-skeleton-bar h-3.5 w-5/6 rounded-md" />
            <div className="glass-skeleton-bar h-3.5 w-4/6 rounded-md" />
          </div>
          <div className="space-y-3 p-3 md:col-span-7">
            <div className="glass-skeleton-subtile h-16 w-full rounded-xl" />
            <div className="glass-skeleton-subtile h-16 w-full rounded-xl" />
            <div className="glass-skeleton-subtile h-16 w-full rounded-xl" />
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
  const [phase, setPhase] = useState<TransitionPhase>("idle");
  const [targetKind, setTargetKind] = useState<TransitionTarget>("workspace");
  const [origin, setOrigin] = useState<TransitionOrigin>({
    xPct: 50,
    yPct: 40,
    dxPx: 0,
    dyPx: 0,
    scaleX: 0.16,
    scaleY: 0.08,
  });

  const targetPathRef = useRef<string | null>(null);
  const pushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dwellTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const revealTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const safetyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prefetchedRef = useRef<Set<string>>(new Set());

  const clearTimers = useCallback(() => {
    if (pushTimerRef.current) {
      clearTimeout(pushTimerRef.current);
      pushTimerRef.current = null;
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
    revealTimerRef.current = setTimeout(() => {
      revealTimerRef.current = null;
      targetPathRef.current = null;
      setPhase("idle");
    }, REVEAL_DURATION_MS);
  }, []);

  useEffect(() => {
    if (
      phase === "entering" &&
      targetPathRef.current !== null &&
      pathname === targetPathRef.current
    ) {
      if (dwellTimerRef.current) clearTimeout(dwellTimerRef.current);
      dwellTimerRef.current = setTimeout(() => {
        dwellTimerRef.current = null;
        beginReveal();
      }, SKELETON_DWELL_MS);
    }
  }, [pathname, phase, beginReveal]);

  useEffect(() => {
    if (typeof document === "undefined") return;
    if (phase === "idle") {
      document.documentElement.removeAttribute("data-glass-transition");
    } else {
      document.documentElement.setAttribute("data-glass-transition", phase);
    }
    return () => {
      document.documentElement.removeAttribute("data-glass-transition");
    };
  }, [phase]);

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
        const btnCenterX = rect.left + rect.width / 2;
        const btnCenterY = rect.top + rect.height / 2;
        const dxPx = btnCenterX - vw / 2;
        const dyPx = btnCenterY - vh / 2;
        const scaleX = Math.max(0.12, Math.min(0.45, rect.width / vw));
        const scaleY = Math.max(0.06, Math.min(0.25, rect.height / vh));
        setOrigin({
          xPct: Math.min(92, Math.max(8, (btnCenterX / vw) * 100)),
          yPct: Math.min(92, Math.max(8, (btnCenterY / vh) * 100)),
          dxPx,
          dyPx,
          scaleX,
          scaleY,
        });
      } else {
        setOrigin({
          xPct: 50,
          yPct: 42,
          dxPx: 0,
          dyPx: -40,
          scaleX: 0.18,
          scaleY: 0.08,
        });
      }

      setTargetKind(nextPath.startsWith("/workspace") ? "workspace" : "home");
      targetPathRef.current = nextPath;
      setPhase("entering");

      pushTimerRef.current = setTimeout(() => {
        pushTimerRef.current = null;
        router.push(href);
      }, ENTER_PUSH_DELAY_MS);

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
        "--glass-dx": `${origin.dxPx.toFixed(1)}px`,
        "--glass-dy": `${origin.dyPx.toFixed(1)}px`,
        "--glass-sx": origin.scaleX.toFixed(3),
        "--glass-sy": origin.scaleY.toFixed(3),
      }) as CSSProperties,
    [origin]
  );

  return (
    <WorkspaceTransitionContext.Provider value={value}>
      <div className="glass-page-stage">{children}</div>
      {phase !== "idle" && (
        <div
          aria-hidden="true"
          data-phase={phase}
          style={stageStyle}
          className="glass-route-veil"
        >
          <div className="glass-route-veil__backdrop" />
          <div className="glass-route-veil__lens">
            {targetKind === "workspace" ? (
              <WorkspaceSkeletonInsideGlass />
            ) : (
              <HomeSkeletonInsideGlass />
            )}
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

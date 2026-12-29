import { Star } from "lucide-react";

const DEFAULT_REPO =
  process.env.NEXT_PUBLIC_GITHUB_REPO?.trim() || "John-Varghese-EH/BriefReady";

const POSITIVE_TTL_MS = 60 * 60 * 1000; // 1 hour
const NEGATIVE_TTL_MS = 5 * 60 * 1000; // 5 minutes backoff on network/rate-limit failure
const FIRST_HIT_BUDGET_MS = 350;

interface StarCacheEntry {
  stars: number | null;
  expiresAt: number;
}

const starCache = new Map<string, StarCacheEntry>();
const inFlightFetch = new Map<string, Promise<number | null>>();

function triggerBackgroundRefresh(repo: string): Promise<number | null> {
  const existing = inFlightFetch.get(repo);
  if (existing) return existing;

  const promise = (async () => {
    try {
      const res = await fetch(`https://api.github.com/repos/${repo}`, {
        headers: {
          Accept: "application/vnd.github+json",
          "User-Agent": "BriefReady-App",
        },
        cache: "no-store",
        signal: AbortSignal.timeout(1500),
      });
      if (!res.ok) {
        starCache.set(repo, {
          stars: starCache.get(repo)?.stars ?? null,
          expiresAt: Date.now() + NEGATIVE_TTL_MS,
        });
        return starCache.get(repo)?.stars ?? null;
      }
      const data = (await res.json()) as { stargazers_count?: unknown };
      const count =
        typeof data.stargazers_count === "number" ? data.stargazers_count : null;
      starCache.set(repo, {
        stars: count,
        expiresAt: Date.now() + (count !== null ? POSITIVE_TTL_MS : NEGATIVE_TTL_MS),
      });
      return count;
    } catch {
      const prev = starCache.get(repo)?.stars ?? null;
      starCache.set(repo, {
        stars: prev,
        expiresAt: Date.now() + NEGATIVE_TTL_MS,
      });
      return prev;
    } finally {
      inFlightFetch.delete(repo);
    }
  })();

  inFlightFetch.set(repo, promise);
  return promise;
}

async function fetchStarCount(repo: string): Promise<number | null> {
  if (!repo || !repo.includes("/")) return null;
  const now = Date.now();
  const cached = starCache.get(repo);

  if (cached && cached.expiresAt > now) {
    return cached.stars;
  }

  // Stale-while-revalidate: serve stale value immediately and refresh once in background
  if (cached) {
    void triggerBackgroundRefresh(repo);
    return cached.stars;
  }

  // Cold cache: coalesce all concurrent requests into one fetch and cap SSR wait budget
  const pending = triggerBackgroundRefresh(repo);
  const raceResult = await Promise.race<number | null>([
    pending,
    new Promise<null>((resolve) =>
      setTimeout(() => resolve(null), FIRST_HIT_BUDGET_MS)
    ),
  ]);
  return raceResult;
}

export async function GitHubStarPill() {
  const stars = await fetchStarCount(DEFAULT_REPO);
  const href = `https://github.com/${DEFAULT_REPO}`;

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={
        stars !== null
          ? `GitHub ${stars.toLocaleString()} stars for ${DEFAULT_REPO}`
          : `GitHub Star ${DEFAULT_REPO}`
      }
      className="group tactile-btn inline-flex h-8 items-center gap-1.5 rounded-lg border border-hairline bg-surface/90 px-2.5 text-xs font-medium text-ink hover:border-strong focus-visible:ring-2 focus-visible:ring-accent"
    >
      <svg
        width="14"
        height="14"
        viewBox="0 0 24 24"
        fill="currentColor"
        aria-hidden="true"
        className="shrink-0 text-ink"
      >
        <path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0 0 24 12c0-6.63-5.37-12-12-12Z" />
      </svg>
      <span className="hidden sm:inline">GitHub</span>
      <span className="inline-flex items-center gap-1 rounded-md bg-subtle px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-ink-secondary">
        <Star
          className="h-3 w-3 transition-colors group-hover:fill-[#F59E0B] group-hover:text-[#F59E0B]"
          strokeWidth={1.75}
        />
        {stars !== null ? <span>{stars.toLocaleString()}</span> : <span>Star</span>}
      </span>
    </a>
  );
}

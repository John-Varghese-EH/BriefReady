import type { CompiledBrief } from "./verifier";

export const STORAGE_DRAFTS_KEY = "briefready:drafts:v1";
const STORAGE_DRAFTS_LOCK_KEY = "briefready:drafts:lock:v1";
const STORAGE_DRAFTS_CLEARED_AT_KEY = "briefready:drafts:cleared-at:v1";
const LOCK_TTL_MS = 2500;
const MAX_LOCK_ATTEMPTS = 120;
const MAX_SAVED_DRAFTS = 8;

export interface SavedDraft {
  id: string;
  title: string;
  updatedAt: string;
  updatedAtMs: number;
  rawText: string;
  brief: CompiledBrief;
  selectedQuestionIds?: string[];
}

interface MutexRecord {
  owner: string;
  expiresAt: number;
}

let inTabQueue: Promise<unknown> = Promise.resolve();
let inTabClearedAtMs = 0;
let lastMonotonicMs = 0;

function nextMonotonicNow(): number {
  const now = Date.now();
  lastMonotonicMs = now > lastMonotonicMs ? now : lastMonotonicMs + 1;
  return lastMonotonicMs;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function makeOwnerToken(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function readMutex(storage: Storage): MutexRecord | null {
  try {
    const raw = storage.getItem(STORAGE_DRAFTS_LOCK_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<MutexRecord>;
    if (
      typeof parsed.owner === "string" &&
      typeof parsed.expiresAt === "number"
    ) {
      return { owner: parsed.owner, expiresAt: parsed.expiresAt };
    }
  } catch {
    // Corrupted lock record is treated as expired
  }
  return null;
}

/**
 * Cross-tab localStorage compare-and-verify mutex used when Web Locks API
 * is unavailable or rejects. Uses bounded backoff and TTL expiry so a crashed
 * tab can never deadlock draft persistence.
 */
async function runWithStorageMutex<T>(
  storage: Storage,
  fn: () => T | Promise<T>
): Promise<T> {
  const owner = makeOwnerToken();
  let acquired = false;

  for (let attempt = 0; attempt < MAX_LOCK_ATTEMPTS; attempt += 1) {
    const now = Date.now();
    const existing = readMutex(storage);
    if (!existing || existing.expiresAt <= now) {
      try {
        storage.setItem(
          STORAGE_DRAFTS_LOCK_KEY,
          JSON.stringify({ owner, expiresAt: now + LOCK_TTL_MS })
        );
        const verified = readMutex(storage);
        if (verified && verified.owner === owner) {
          acquired = true;
          break;
        }
      } catch {
        // Storage unavailable; fall through
        break;
      }
    }
    await sleep(15 + Math.floor(Math.random() * 25));
  }

  try {
    return await fn();
  } finally {
    if (acquired) {
      try {
        const current = readMutex(storage);
        if (current && current.owner === owner) {
          storage.removeItem(STORAGE_DRAFTS_LOCK_KEY);
        }
      } catch {
        // Ignore cleanup errors
      }
    }
  }
}

/**
 * Coordinates every draft read-modify-write and clear operation across tabs.
 * Serializes in-tab calls via a promise queue, uses Web Locks API when available,
 * and handles lock-request rejections cleanly by falling back to the storage mutex.
 */
export function runWithDraftStorageLock<T>(
  fn: () => T | Promise<T>,
  storageOverride?: Storage
): Promise<T> {
  const execute = async (): Promise<T> => {
    const storage =
      storageOverride ??
      (typeof localStorage !== "undefined" ? localStorage : undefined);

    if (
      !storageOverride &&
      typeof navigator !== "undefined" &&
      "locks" in navigator &&
      typeof navigator.locks?.request === "function"
    ) {
      try {
        return await navigator.locks.request(STORAGE_DRAFTS_KEY, async () => {
          return await fn();
        });
      } catch {
        // Fallback cleanly if Web Locks rejects (e.g., restricted iframe or security policy)
        if (storage) {
          return await runWithStorageMutex(storage, fn);
        }
        return await fn();
      }
    }

    if (storage) {
      return await runWithStorageMutex(storage, fn);
    }
    return await fn();
  };

  const next = inTabQueue.then(execute, execute);
  inTabQueue = next.catch(() => undefined);
  return next;
}

export function readDraftsSnapshot(storageOverride?: Storage): SavedDraft[] {
  const storage =
    storageOverride ??
    (typeof localStorage !== "undefined" ? localStorage : undefined);
  if (!storage) return [];
  try {
    const raw = storage.getItem(STORAGE_DRAFTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SavedDraft[]) : [];
  } catch {
    return [];
  }
}

export function createSavedDraftEntry(
  text: string,
  brief: CompiledBrief,
  selectedIds?: Set<string>
): SavedDraft {
  const now = nextMonotonicNow();
  return {
    id: `${now}-${Math.random().toString(36).slice(2, 6)}`,
    title: brief.projectTitle,
    updatedAt: new Date(now).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    }),
    updatedAtMs: now,
    rawText: text,
    brief,
    selectedQuestionIds: selectedIds ? Array.from(selectedIds) : undefined,
  };
}

function readClearedAt(storage: Storage): number {
  try {
    const raw = Number(storage.getItem(STORAGE_DRAFTS_CLEARED_AT_KEY) || "0");
    return Number.isFinite(raw) ? Math.max(raw, inTabClearedAtMs) : inTabClearedAtMs;
  } catch {
    return inTabClearedAtMs;
  }
}

export function saveDraftCoordinated(
  entry: SavedDraft,
  storageOverride?: Storage
): Promise<SavedDraft[]> {
  return runWithDraftStorageLock(() => {
    const storage =
      storageOverride ??
      (typeof localStorage !== "undefined" ? localStorage : undefined);
    if (!storage) return [];

    // Do not resurrect drafts if a clear happened at or after this save was queued
    const clearedAt = readClearedAt(storage);
    if (clearedAt >= entry.updatedAtMs) {
      return readDraftsSnapshot(storage);
    }

    try {
      const latestStored = readDraftsSnapshot(storage);
      const mergedByText = new Map<string, SavedDraft>();
      for (const item of latestStored) {
        mergedByText.set(item.rawText, item);
      }
      const existing = mergedByText.get(entry.rawText);
      if (
        !existing ||
        entry.updatedAtMs >= (existing.updatedAtMs ?? 0)
      ) {
        mergedByText.set(entry.rawText, entry);
      }
      const next = Array.from(mergedByText.values())
        .sort((a, b) => (b.updatedAtMs ?? 0) - (a.updatedAtMs ?? 0))
        .slice(0, MAX_SAVED_DRAFTS);
      storage.setItem(STORAGE_DRAFTS_KEY, JSON.stringify(next));
      return next;
    } catch {
      return readDraftsSnapshot(storage);
    }
  }, storageOverride);
}

export function deleteDraftCoordinated(
  draftId: string,
  storageOverride?: Storage
): Promise<SavedDraft[]> {
  return runWithDraftStorageLock(() => {
    const storage =
      storageOverride ??
      (typeof localStorage !== "undefined" ? localStorage : undefined);
    if (!storage) return [];

    try {
      const latestStored = readDraftsSnapshot(storage);
      const next = latestStored.filter((d) => d.id !== draftId);
      storage.setItem(STORAGE_DRAFTS_KEY, JSON.stringify(next));
      return next;
    } catch {
      return readDraftsSnapshot(storage);
    }
  }, storageOverride);
}

export function clearDraftsCoordinated(
  options?: {
    extraKeysToRemove?: string[];
  },
  storageOverride?: Storage
): Promise<void> {
  return runWithDraftStorageLock(() => {
    const storage =
      storageOverride ??
      (typeof localStorage !== "undefined" ? localStorage : undefined);
    const now = nextMonotonicNow();
    inTabClearedAtMs = Math.max(inTabClearedAtMs, now);
    if (!storage) return;

    try {
      storage.removeItem(STORAGE_DRAFTS_KEY);
      if (options?.extraKeysToRemove) {
        for (const key of options.extraKeysToRemove) {
          storage.removeItem(key);
        }
      }
      // Record non-PII numeric clear timestamp so queued saves in other tabs cannot resurrect cleared drafts
      storage.setItem(STORAGE_DRAFTS_CLEARED_AT_KEY, String(now));
    } catch {
      // Ignore storage errors in restricted environments
    }
  }, storageOverride);
}

export function resetInTabClearMarkerForTest(): void {
  inTabClearedAtMs = 0;
  lastMonotonicMs = 0;
}

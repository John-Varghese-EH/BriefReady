import type { CompiledBrief } from "./verifier";

export const STORAGE_DRAFTS_KEY = "briefready:drafts:v1";
export const STORAGE_DRAFT_ITEM_PREFIX = "briefready:draft:v2:";
const STORAGE_DRAFT_DEL_PREFIX = "briefready:draft:del:v2:";
const STORAGE_DRAFTS_EPOCH_KEY = "briefready:drafts:epoch:v2";
const MAX_SAVED_DRAFTS = 8;

export interface DraftSaveContext {
  clearEpoch: number;
  deletionCount: number;
}

export interface SavedDraft {
  id: string;
  title: string;
  updatedAt: string;
  updatedAtMs: number;
  rawText: string;
  brief: CompiledBrief;
  selectedQuestionIds?: string[];
  clearEpoch?: number;
  baseDeletionCount?: number;
}

let inTabQueue: Promise<unknown> = Promise.resolve();
let lastMonotonicMs = 0;

function nextMonotonicNow(): number {
  const now = Date.now();
  lastMonotonicMs = now > lastMonotonicMs ? now : lastMonotonicMs + 1;
  return lastMonotonicMs;
}

/**
 * Deterministic non-PII 64-bit dual-FNV-1a key hash for a draft's rawText so
 * each distinct draft is stored under its own independent localStorage key.
 */
export function draftHashForText(rawText: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < rawText.length; i += 1) {
    const code = rawText.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= code + ((i + 1) & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(16).padStart(8, "0")}${h2.toString(16).padStart(8, "0")}-${rawText.length}`;
}

export function isDraftStorageKey(key: string | null): boolean {
  if (key === null) return true;
  return (
    key === STORAGE_DRAFTS_KEY ||
    key === STORAGE_DRAFTS_EPOCH_KEY ||
    key.startsWith(STORAGE_DRAFT_ITEM_PREFIX) ||
    key.startsWith(STORAGE_DRAFT_DEL_PREFIX)
  );
}

function resolveStorage(storageOverride?: Storage): Storage | undefined {
  if (storageOverride) return storageOverride;
  if (typeof localStorage !== "undefined") return localStorage;
  return undefined;
}

function readNonNegativeInt(storage: Storage, key: string): number {
  try {
    const raw = storage.getItem(key);
    if (!raw) return 0;
    const parsed = Number.parseInt(raw, 10);
    return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

export function readClearEpoch(storageOverride?: Storage): number {
  const storage = resolveStorage(storageOverride);
  if (!storage) return 0;
  return readNonNegativeInt(storage, STORAGE_DRAFTS_EPOCH_KEY);
}

function readDeletionCount(storage: Storage, draftHash: string): number {
  return readNonNegativeInt(storage, `${STORAGE_DRAFT_DEL_PREFIX}${draftHash}`);
}

export function captureDraftContext(
  rawText: string,
  storageOverride?: Storage
): DraftSaveContext {
  const storage = resolveStorage(storageOverride);
  if (!storage) {
    return { clearEpoch: 0, deletionCount: 0 };
  }
  const hash = draftHashForText(rawText);
  return {
    clearEpoch: readNonNegativeInt(storage, STORAGE_DRAFTS_EPOCH_KEY),
    deletionCount: readDeletionCount(storage, hash),
  };
}

function listStorageKeysWithPrefix(storage: Storage, prefix: string): string[] {
  const keys: string[] = [];
  for (let i = 0; i < storage.length; i += 1) {
    const key = storage.key(i);
    if (key && key.startsWith(prefix)) {
      keys.push(key);
    }
  }
  return keys;
}

function isSavedDraftRecord(value: unknown): value is SavedDraft {
  if (!value || typeof value !== "object") return false;
  const rec = value as Record<string, unknown>;
  return (
    typeof rec.id === "string" &&
    typeof rec.title === "string" &&
    typeof rec.rawText === "string" &&
    typeof rec.updatedAt === "string" &&
    Boolean(rec.brief && typeof rec.brief === "object")
  );
}

/**
 * Coordinates every draft storage operation. Serializes in-tab calls via a
 * promise queue and uses Web Locks API when available. If lock acquisition
 * itself rejects (for example in a restricted iframe), falls back cleanly to
 * direct execution, which remains safe across tabs because each draft uses an
 * independent storage key guarded by shared integer epochs and deletion counts.
 */
export function runWithDraftStorageLock<T>(
  fn: () => T | Promise<T>,
  storageOverride?: Storage
): Promise<T> {
  const execute = async (): Promise<T> => {
    if (
      !storageOverride &&
      typeof navigator !== "undefined" &&
      "locks" in navigator &&
      typeof navigator.locks?.request === "function"
    ) {
      let callbackEntered = false;
      try {
        return await navigator.locks.request(STORAGE_DRAFTS_KEY, async () => {
          callbackEntered = true;
          return await fn();
        });
      } catch (err) {
        if (callbackEntered) {
          throw err;
        }
        // Web Locks acquisition rejected before entering callback; direct
        // execution remains safe via per-draft keys and integer epochs.
        return await fn();
      }
    }

    return await fn();
  };

  const next = inTabQueue.then(execute, execute);
  inTabQueue = next.catch(() => undefined);
  return next;
}

export function readDraftsSnapshot(storageOverride?: Storage): SavedDraft[] {
  const storage = resolveStorage(storageOverride);
  if (!storage) return [];

  const mergedByText = new Map<string, SavedDraft>();

  // 1. Read legacy single-key drafts first so v2 per-draft keys take precedence
  try {
    const legacyRaw = storage.getItem(STORAGE_DRAFTS_KEY);
    if (legacyRaw) {
      const parsed = JSON.parse(legacyRaw);
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (isSavedDraftRecord(item)) {
            mergedByText.set(item.rawText, item);
          }
        }
      }
    }
  } catch {
    // Ignore malformed legacy payload
  }

  // 2. Read independent v2 per-draft keys
  try {
    const v2Keys = listStorageKeysWithPrefix(storage, STORAGE_DRAFT_ITEM_PREFIX);
    for (const key of v2Keys) {
      try {
        const raw = storage.getItem(key);
        if (!raw) continue;
        const parsed = JSON.parse(raw);
        if (isSavedDraftRecord(parsed)) {
          const existing = mergedByText.get(parsed.rawText);
          if (
            !existing ||
            (parsed.updatedAtMs ?? 0) >= (existing.updatedAtMs ?? 0)
          ) {
            mergedByText.set(parsed.rawText, parsed);
          }
        }
      } catch {
        // Ignore individual corrupted entry
      }
    }
  } catch {
    // Ignore storage enumeration failure
  }

  return Array.from(mergedByText.values())
    .sort((a, b) => (b.updatedAtMs ?? 0) - (a.updatedAtMs ?? 0))
    .slice(0, MAX_SAVED_DRAFTS);
}

export function createSavedDraftEntry(
  text: string,
  brief: CompiledBrief,
  selectedIds?: Set<string>,
  storageOverride?: Storage,
  contextOverride?: DraftSaveContext
): SavedDraft {
  const now = nextMonotonicNow();
  const context = contextOverride ?? captureDraftContext(text, storageOverride);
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
    clearEpoch: context.clearEpoch,
    baseDeletionCount: context.deletionCount,
  };
}

function pruneLegacyDraftByPredicate(
  storage: Storage,
  shouldRemove: (draft: SavedDraft) => boolean
): void {
  const legacyRaw = storage.getItem(STORAGE_DRAFTS_KEY);
  if (!legacyRaw) return;
  try {
    const parsed = JSON.parse(legacyRaw);
    if (!Array.isArray(parsed)) {
      storage.removeItem(STORAGE_DRAFTS_KEY);
      return;
    }
    const remaining = parsed.filter(
      (item) => isSavedDraftRecord(item) && !shouldRemove(item)
    );
    if (remaining.length === 0) {
      storage.removeItem(STORAGE_DRAFTS_KEY);
    } else if (remaining.length !== parsed.length) {
      storage.setItem(STORAGE_DRAFTS_KEY, JSON.stringify(remaining));
    }
  } catch {
    storage.removeItem(STORAGE_DRAFTS_KEY);
  }
}

export function saveDraftCoordinated(
  entry: SavedDraft,
  storageOverride?: Storage
): Promise<SavedDraft[]> {
  return runWithDraftStorageLock(() => {
    const storage = resolveStorage(storageOverride);
    if (!storage) {
      throw new Error("Browser storage is unavailable.");
    }

    const currentEpoch = readNonNegativeInt(storage, STORAGE_DRAFTS_EPOCH_KEY);
    const entryEpoch =
      typeof entry.clearEpoch === "number" && Number.isSafeInteger(entry.clearEpoch)
        ? entry.clearEpoch
        : 0;

    // Reject stale saves captured before a cross-tab or in-tab clear
    if (currentEpoch > entryEpoch) {
      return readDraftsSnapshot(storage);
    }

    const hash = draftHashForText(entry.rawText);
    const currentDeletionCount = readDeletionCount(storage, hash);
    const entryBaseDeletionCount =
      typeof entry.baseDeletionCount === "number" &&
      Number.isSafeInteger(entry.baseDeletionCount)
        ? entry.baseDeletionCount
        : 0;

    // Reject stale saves captured before this draft was deleted
    if (currentDeletionCount > entryBaseDeletionCount) {
      return readDraftsSnapshot(storage);
    }

    const itemKey = `${STORAGE_DRAFT_ITEM_PREFIX}${hash}`;
    let existing: SavedDraft | null = null;
    try {
      const rawExisting = storage.getItem(itemKey);
      if (rawExisting) {
        const parsed = JSON.parse(rawExisting);
        if (isSavedDraftRecord(parsed)) {
          existing = parsed;
        }
      }
    } catch {
      existing = null;
    }

    const shouldWrite =
      !existing ||
      existing.rawText !== entry.rawText ||
      entryEpoch > (existing.clearEpoch ?? 0) ||
      (entry.updatedAtMs ?? 0) >= (existing.updatedAtMs ?? 0);

    if (shouldWrite) {
      storage.setItem(
        itemKey,
        JSON.stringify({
          ...entry,
          clearEpoch: entryEpoch,
          baseDeletionCount: entryBaseDeletionCount,
        })
      );

      // Remove superseded copy from legacy v1 array if present
      try {
        pruneLegacyDraftByPredicate(storage, (d) => d.rawText === entry.rawText);
      } catch {
        // Non-fatal legacy cleanup
      }

      // Evict oldest v2 keys beyond MAX_SAVED_DRAFTS, never evicting the key just written
      const v2Entries: Array<{ key: string; updatedAtMs: number }> = [];
      for (const key of listStorageKeysWithPrefix(storage, STORAGE_DRAFT_ITEM_PREFIX)) {
        try {
          const raw = storage.getItem(key);
          if (!raw) continue;
          const parsed = JSON.parse(raw);
          if (isSavedDraftRecord(parsed)) {
            v2Entries.push({ key, updatedAtMs: parsed.updatedAtMs ?? 0 });
          }
        } catch {
          // Skip malformed entries
        }
      }
      if (v2Entries.length > MAX_SAVED_DRAFTS) {
        v2Entries.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
        for (const excess of v2Entries.slice(MAX_SAVED_DRAFTS)) {
          if (excess.key !== itemKey) {
            storage.removeItem(excess.key);
          }
        }
      }
    }

    return readDraftsSnapshot(storage);
  }, storageOverride);
}

export function deleteDraftCoordinated(
  draftId: string,
  storageOverride?: Storage,
  draftRawText?: string
): Promise<SavedDraft[]> {
  return runWithDraftStorageLock(() => {
    const storage = resolveStorage(storageOverride);
    if (!storage) {
      throw new Error("Browser storage is unavailable.");
    }

    const hashesToTombstone = new Set<string>();
    const keysToRemove: string[] = [];

    if (typeof draftRawText === "string" && draftRawText.length > 0) {
      const directHash = draftHashForText(draftRawText);
      hashesToTombstone.add(directHash);
    }

    for (const key of listStorageKeysWithPrefix(storage, STORAGE_DRAFT_ITEM_PREFIX)) {
      try {
        const raw = storage.getItem(key);
        if (!raw) continue;
        const parsed = JSON.parse(raw);
        if (isSavedDraftRecord(parsed) && parsed.id === draftId) {
          hashesToTombstone.add(draftHashForText(parsed.rawText));
          keysToRemove.push(key);
        }
      } catch {
        // Ignore corrupted entry
      }
    }

    // Check legacy v1 storage for matching draft IDs so tombstones cover them too
    try {
      const legacyRaw = storage.getItem(STORAGE_DRAFTS_KEY);
      if (legacyRaw) {
        const parsed = JSON.parse(legacyRaw);
        if (Array.isArray(parsed)) {
          for (const item of parsed) {
            if (isSavedDraftRecord(item) && item.id === draftId) {
              hashesToTombstone.add(draftHashForText(item.rawText));
            }
          }
        }
      }
    } catch {
      // Ignore malformed legacy payload
    }

    // Write and verify deletion tombstones BEFORE removing draft keys
    for (const hash of hashesToTombstone) {
      const delKey = `${STORAGE_DRAFT_DEL_PREFIX}${hash}`;
      const nextCount = readDeletionCount(storage, hash) + 1;
      storage.setItem(delKey, String(nextCount));
      const verifiedCount = readDeletionCount(storage, hash);
      if (verifiedCount < nextCount) {
        throw new Error("Failed to persist draft deletion marker.");
      }
    }

    for (const key of keysToRemove) {
      storage.removeItem(key);
    }
    if (typeof draftRawText === "string" && draftRawText.length > 0) {
      const directKey = `${STORAGE_DRAFT_ITEM_PREFIX}${draftHashForText(draftRawText)}`;
      if (!keysToRemove.includes(directKey)) {
        const raw = storage.getItem(directKey);
        if (raw) {
          try {
            const parsed = JSON.parse(raw);
            if (isSavedDraftRecord(parsed) && parsed.id === draftId) {
              storage.removeItem(directKey);
            }
          } catch {
            // Leave unrelated payload untouched
          }
        }
      }
    }

    pruneLegacyDraftByPredicate(storage, (d) => d.id === draftId);

    return readDraftsSnapshot(storage);
  }, storageOverride);
}

export function clearDraftsCoordinated(
  options?: {
    extraKeysToRemove?: string[];
  },
  storageOverride?: Storage
): Promise<void> {
  return runWithDraftStorageLock(() => {
    const storage = resolveStorage(storageOverride);
    if (!storage) {
      throw new Error("Browser storage is unavailable.");
    }

    // 1. Write and verify incremented cross-tab clear epoch BEFORE removing keys
    const nextEpoch = readNonNegativeInt(storage, STORAGE_DRAFTS_EPOCH_KEY) + 1;
    storage.setItem(STORAGE_DRAFTS_EPOCH_KEY, String(nextEpoch));
    const verifiedEpoch = readNonNegativeInt(storage, STORAGE_DRAFTS_EPOCH_KEY);
    if (verifiedEpoch < nextEpoch) {
      throw new Error("Failed to persist draft clear marker.");
    }

    // 2. Remove all per-draft items, per-draft tombstones, legacy array, and extra keys
    const draftItemKeys = listStorageKeysWithPrefix(
      storage,
      STORAGE_DRAFT_ITEM_PREFIX
    );
    const deletionKeys = listStorageKeysWithPrefix(
      storage,
      STORAGE_DRAFT_DEL_PREFIX
    );

    for (const key of draftItemKeys) {
      storage.removeItem(key);
    }
    for (const key of deletionKeys) {
      storage.removeItem(key);
    }
    storage.removeItem(STORAGE_DRAFTS_KEY);

    if (options?.extraKeysToRemove) {
      for (const key of options.extraKeysToRemove) {
        storage.removeItem(key);
      }
    }

    // 3. Verify no draft entries or requested extra keys remain
    const remainingKeys = listStorageKeysWithPrefix(
      storage,
      STORAGE_DRAFT_ITEM_PREFIX
    );
    if (remainingKeys.length > 0 || storage.getItem(STORAGE_DRAFTS_KEY) !== null) {
      throw new Error("Failed to remove all saved drafts from browser storage.");
    }
    if (options?.extraKeysToRemove) {
      for (const key of options.extraKeysToRemove) {
        if (storage.getItem(key) !== null) {
          throw new Error(`Failed to remove browser storage key: ${key}`);
        }
      }
    }
  }, storageOverride);
}

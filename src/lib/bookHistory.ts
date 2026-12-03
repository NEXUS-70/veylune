import { FORBIDDEN_BOOK_KEY } from './lore';

export const BOOK_HISTORY_STORAGE_KEY = 'veylune_book_history_v1';
export const MAX_BOOK_HISTORY_VERSIONS = 20;

export interface BookVersionSnapshot {
  version: number;
  title: string;
  author: string;
  content: string;
  savedAt: string;
  restoredFromVersion?: number;
}

export type BookHistoryMap = Record<string, BookVersionSnapshot[]>;

const memoryBookHistory: BookHistoryMap = {};

function hasLocalStorage(): boolean {
  try {
    return typeof window !== 'undefined' && Boolean(window.localStorage);
  } catch {
    return false;
  }
}

/** Return true when a letter ID or bookKey identifies an immutable story anchor or sacred volume. */
export function isImmutableStoryObject(idOrBookKey: string, isAnchorMeta = false): boolean {
  if (isAnchorMeta) return true;
  if (!idOrBookKey) return false;
  if (idOrBookKey === FORBIDDEN_BOOK_KEY) return true;
  return (
    idOrBookKey.startsWith('anchor_') ||
    idOrBookKey.startsWith('lore_') ||
    idOrBookKey.startsWith('secret_') ||
    idOrBookKey.startsWith('first_')
  );
}

/** Reject overwrite, hide, or deletion attempts against immutable anchors and story relics. */
export function assertMutableStoryTarget(
  idOrBookKey: string,
  isAnchorMeta = false
): { ok: boolean; error?: string } {
  if (isImmutableStoryObject(idOrBookKey, isAnchorMeta)) {
    return {
      ok: false,
      error: 'Immutable story anchors and sacred volumes cannot be altered or hidden.',
    };
  }
  return { ok: true };
}

/** Load per-book revision histories from localStorage (falling back cleanly in memory/Node). */
export function loadBookHistoryMap(): BookHistoryMap {
  if (!hasLocalStorage()) {
    return { ...memoryBookHistory };
  }
  try {
    const raw = window.localStorage.getItem(BOOK_HISTORY_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed as BookHistoryMap;
  } catch {
    return {};
  }
}

export function saveBookHistoryMap(map: BookHistoryMap): void {
  Object.keys(memoryBookHistory).forEach((k) => delete memoryBookHistory[k]);
  Object.assign(memoryBookHistory, map);
  if (!hasLocalStorage()) return;
  try {
    window.localStorage.setItem(BOOK_HISTORY_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

export function getBookVersions(map: BookHistoryMap, bookKey: string): BookVersionSnapshot[] {
  return map[bookKey] ?? [];
}

/** Merge remote shared book_versions rows with any local cache entries, sorted ascending by version. */
export function mergeBookVersions(
  local: readonly BookVersionSnapshot[],
  remote: readonly BookVersionSnapshot[]
): BookVersionSnapshot[] {
  if (remote.length === 0) return [...local];
  const byVer = new Map<number, BookVersionSnapshot>();
  for (const v of local) byVer.set(v.version, v);
  for (const v of remote) byVer.set(v.version, v);
  return Array.from(byVer.values()).sort((a, b) => a.version - b.version);
}

/**
 * Record a book edit in version history.
 * If no prior history exists and `baseline` is supplied, preserves the original v1 text first.
 */
export function appendBookVersion(
  map: BookHistoryMap,
  bookKey: string,
  nextDraft: { title: string; author?: string | null; content: string; restoredFromVersion?: number },
  baseline?: { title: string; author?: string | null; content: string }
): { ok: boolean; error?: string; nextMap: BookHistoryMap; versions: BookVersionSnapshot[] } {
  const guard = assertMutableStoryTarget(bookKey);
  if (!guard.ok) {
    return { ok: false, error: guard.error, nextMap: map, versions: map[bookKey] ?? [] };
  }

  const existing = [...(map[bookKey] ?? [])];
  if (existing.length === 0 && baseline) {
    existing.push({
      version: 1,
      title: baseline.title.trim(),
      author: (baseline.author ?? 'Original').trim() || 'Original',
      content: baseline.content,
      savedAt: new Date().toISOString(),
    });
  }

  const nextVersionNum =
    existing.length > 0 ? existing[existing.length - 1].version + 1 : 1;
  const entry: BookVersionSnapshot = {
    version: nextVersionNum,
    title: nextDraft.title.trim(),
    author: (nextDraft.author ?? '').trim() || 'Anonymous',
    content: nextDraft.content.trim(),
    savedAt: new Date().toISOString(),
    ...(nextDraft.restoredFromVersion !== undefined
      ? { restoredFromVersion: nextDraft.restoredFromVersion }
      : {}),
  };

  const merged = [...existing, entry];
  const capped =
    merged.length > MAX_BOOK_HISTORY_VERSIONS
      ? [merged[0], ...merged.slice(merged.length - (MAX_BOOK_HISTORY_VERSIONS - 1))]
      : merged;

  const nextMap: BookHistoryMap = { ...map, [bookKey]: capped };
  return { ok: true, nextMap, versions: capped };
}

/**
 * Revert a rewritten book back to any previously saved version number,
 * preserving the rollback step cleanly in history while returning restored text.
 */
export function revertBookToVersion(
  map: BookHistoryMap,
  bookKey: string,
  targetVersion: number
): {
  ok: boolean;
  error?: string;
  restored?: { title: string; author: string; content: string };
  nextMap: BookHistoryMap;
  versions: BookVersionSnapshot[];
} {
  const guard = assertMutableStoryTarget(bookKey);
  if (!guard.ok) {
    return { ok: false, error: guard.error, nextMap: map, versions: map[bookKey] ?? [] };
  }

  const list = map[bookKey] ?? [];
  const target = list.find((v) => v.version === targetVersion);
  if (!target) {
    return {
      ok: false,
      error: `Version ${targetVersion} not found for this book.`,
      nextMap: map,
      versions: list,
    };
  }

  const appended = appendBookVersion(map, bookKey, {
    title: target.title,
    author: target.author,
    content: target.content,
    restoredFromVersion: target.version,
  });

  return {
    ok: appended.ok,
    error: appended.error,
    restored: {
      title: target.title,
      author: target.author,
      content: target.content,
    },
    nextMap: appended.nextMap,
    versions: appended.versions,
  };
}

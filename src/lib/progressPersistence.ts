import type { LetterThread } from './letterSchema';
import { isSupabaseConfigured, supabase, type Letter } from './supabase';
import { createInitialTaskEngineState, type TaskEngineState } from './tasks';
import type { ActiveWard } from './wards';

export const PROGRESS_STORAGE_KEY = 'veylune.progress.v1';

export interface PlayerProgressSnapshot {
  version: 1;
  readAnchorIds: string[];
  readLetterCounts: Record<string, number>;
  ledgerLines: Partial<Record<LetterThread, string[]>>;
  taskState: TaskEngineState;
  wards: ActiveWard[];
  shownHints: Record<string, boolean>;
  secretLetters: Letter[];
  updatedAt: string;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function getSafeLocalStorage(storage?: StorageLike): StorageLike | null {
  if (storage) return storage;
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function uniqStrings(items: unknown): string[] {
  if (!Array.isArray(items)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    if (typeof item === 'string' && item && !seen.has(item)) {
      seen.add(item);
      out.push(item);
    }
  }
  return out;
}

function normalizeCounts(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
      out[k] = Math.floor(v);
    }
  }
  return out;
}

function normalizeBoolMap(raw: unknown): Record<string, boolean> {
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<string, boolean> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === 'boolean' && v) out[k] = true;
  }
  return out;
}

function normalizeLedgerLines(raw: unknown): Partial<Record<LetterThread, string[]>> {
  if (!raw || typeof raw !== 'object') return {};
  const out: Partial<Record<LetterThread, string[]>> = {};
  for (const [thread, lines] of Object.entries(raw as Record<string, unknown>)) {
    const clean = uniqStrings(lines);
    if (clean.length > 0) {
      out[thread as LetterThread] = clean;
    }
  }
  return out;
}

function normalizeTaskState(raw: unknown): TaskEngineState {
  const base = createInitialTaskEngineState();
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Partial<TaskEngineState>;
  return {
    active: r.active && typeof r.active === 'object' ? r.active : base.active,
    completedIds: uniqStrings(r.completedIds),
    pages: typeof r.pages === 'number' && Number.isFinite(r.pages) ? Math.max(0, r.pages) : 0,
    carriedItems: uniqStrings(r.carriedItems),
  };
}

function normalizeWards(raw: unknown): ActiveWard[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (w): w is ActiveWard =>
      Boolean(w) &&
      typeof w === 'object' &&
      typeof (w as ActiveWard).id === 'string' &&
      typeof (w as ActiveWard).tier === 'number'
  );
}

function normalizeSecretLetters(raw: unknown): Letter[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (l): l is Letter =>
      Boolean(l) &&
      typeof l === 'object' &&
      typeof (l as Letter).id === 'string' &&
      typeof (l as Letter).body === 'string'
  );
}

export function createProgressSnapshot(input: {
  readAnchorIds: string[];
  readLetterCounts: Record<string, number>;
  ledgerLines: Partial<Record<LetterThread, string[]>>;
  taskState: TaskEngineState;
  wards: ActiveWard[];
  shownHints: Record<string, boolean>;
  secretLetters: Letter[];
  updatedAt?: string;
}): PlayerProgressSnapshot {
  return {
    version: 1,
    readAnchorIds: uniqStrings(input.readAnchorIds),
    readLetterCounts: normalizeCounts(input.readLetterCounts),
    ledgerLines: normalizeLedgerLines(input.ledgerLines),
    taskState: normalizeTaskState(input.taskState),
    wards: normalizeWards(input.wards),
    shownHints: normalizeBoolMap(input.shownHints),
    secretLetters: normalizeSecretLetters(input.secretLetters),
    updatedAt: input.updatedAt ?? new Date().toISOString(),
  };
}

export function parseProgressSnapshot(raw: string | null): PlayerProgressSnapshot | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<PlayerProgressSnapshot> | null;
    if (!parsed || typeof parsed !== 'object') return null;
    return createProgressSnapshot({
      readAnchorIds: uniqStrings(parsed.readAnchorIds),
      readLetterCounts: normalizeCounts(parsed.readLetterCounts),
      ledgerLines: normalizeLedgerLines(parsed.ledgerLines),
      taskState: normalizeTaskState(parsed.taskState),
      wards: normalizeWards(parsed.wards),
      shownHints: normalizeBoolMap(parsed.shownHints),
      secretLetters: normalizeSecretLetters(parsed.secretLetters),
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : undefined,
    });
  } catch {
    return null;
  }
}

export function loadLocalProgress(storage?: StorageLike): PlayerProgressSnapshot | null {
  const store = getSafeLocalStorage(storage);
  if (!store) return null;
  try {
    return parseProgressSnapshot(store.getItem(PROGRESS_STORAGE_KEY));
  } catch {
    return null;
  }
}

export function saveLocalProgress(
  snapshot: PlayerProgressSnapshot,
  storage?: StorageLike
): void {
  const store = getSafeLocalStorage(storage);
  if (!store) return;
  try {
    store.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore storage quota / private mode failures
  }
}

export function mergeProgressSnapshots(
  local: PlayerProgressSnapshot | null,
  remote: PlayerProgressSnapshot | null
): PlayerProgressSnapshot | null {
  if (!local) return remote;
  if (!remote) return local;

  const localTs = Date.parse(local.updatedAt) || 0;
  const remoteTs = Date.parse(remote.updatedAt) || 0;
  const primary = remoteTs > localTs ? remote : local;
  const secondary = primary === remote ? local : remote;

  const mergedCounts: Record<string, number> = { ...secondary.readLetterCounts };
  for (const [k, v] of Object.entries(primary.readLetterCounts)) {
    mergedCounts[k] = Math.max(v, mergedCounts[k] ?? 0);
  }

  const mergedLedger: Partial<Record<LetterThread, string[]>> = { ...secondary.ledgerLines };
  for (const [thread, lines] of Object.entries(primary.ledgerLines)) {
    const t = thread as LetterThread;
    mergedLedger[t] = uniqStrings([...(mergedLedger[t] ?? []), ...(lines ?? [])]);
  }

  const secretMap = new Map<string, Letter>();
  for (const l of secondary.secretLetters) secretMap.set(l.id, l);
  for (const l of primary.secretLetters) secretMap.set(l.id, l);

  const mergedHints: Record<string, boolean> = {
    ...secondary.shownHints,
    ...primary.shownHints,
  };

  return createProgressSnapshot({
    readAnchorIds: [...secondary.readAnchorIds, ...primary.readAnchorIds],
    readLetterCounts: mergedCounts,
    ledgerLines: mergedLedger,
    taskState: primary.taskState,
    wards: primary.wards.length > 0 || primary === remote ? primary.wards : secondary.wards,
    shownHints: mergedHints,
    secretLetters: Array.from(secretMap.values()),
    updatedAt: primary.updatedAt,
  });
}

let anonAuthDisabled = false;
let migrationMissingWarned = false;

export async function ensureAnonymousUserId(): Promise<string | null> {
  if (!isSupabaseConfigured || anonAuthDisabled) return null;
  try {
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    if (!sessionError && sessionData.session?.user?.id) {
      return sessionData.session.user.id;
    }
    const { data: anonData, error: anonError } = await supabase.auth.signInAnonymously();
    if (anonError) {
      anonAuthDisabled = true;
      console.warn('Anonymous auth unavailable for player progress:', anonError.message);
      return null;
    }
    return anonData.user?.id ?? anonData.session?.user?.id ?? null;
  } catch {
    return null;
  }
}

export async function loadRemoteProgress(userId: string): Promise<PlayerProgressSnapshot | null> {
  if (!isSupabaseConfigured || !userId) return null;
  const { data, error } = await supabase
    .from('player_progress')
    .select(
      'read_anchor_ids, read_letter_counts, ledger_lines, task_state, wards, shown_hints, secret_letters, updated_at'
    )
    .eq('user_id', userId)
    .maybeSingle();

  if (error) {
    if (!migrationMissingWarned) {
      migrationMissingWarned = true;
      console.warn('Remote progress unavailable (run migration 20261202_01):', error.message);
    }
    return null;
  }
  if (!data) return null;

  return createProgressSnapshot({
    readAnchorIds: uniqStrings(data.read_anchor_ids),
    readLetterCounts: normalizeCounts(data.read_letter_counts),
    ledgerLines: normalizeLedgerLines(data.ledger_lines),
    taskState: normalizeTaskState(data.task_state),
    wards: normalizeWards(data.wards),
    shownHints: normalizeBoolMap(data.shown_hints),
    secretLetters: normalizeSecretLetters(data.secret_letters),
    updatedAt: typeof data.updated_at === 'string' ? data.updated_at : undefined,
  });
}

export async function saveRemoteProgress(
  userId: string,
  snapshot: PlayerProgressSnapshot
): Promise<boolean> {
  if (!isSupabaseConfigured || !userId) return false;
  const { error } = await supabase.from('player_progress').upsert(
    {
      user_id: userId,
      read_anchor_ids: snapshot.readAnchorIds,
      read_letter_counts: snapshot.readLetterCounts,
      ledger_lines: snapshot.ledgerLines,
      task_state: snapshot.taskState,
      wards: snapshot.wards,
      shown_hints: snapshot.shownHints,
      secret_letters: snapshot.secretLetters,
      updated_at: snapshot.updatedAt,
    },
    { onConflict: 'user_id' }
  );

  if (error) {
    if (!migrationMissingWarned) {
      migrationMissingWarned = true;
      console.warn('Could not save remote progress (run migration 20261202_01):', error.message);
    }
    return false;
  }
  return true;
}

export const LETTER_BODY_MIN_LEN = 3;
export const LETTER_BODY_MAX_LEN = 1200;
export const LETTER_SIGNATURE_MAX_LEN = 48;

export const BOOK_TITLE_MAX_LEN = 120;
export const BOOK_AUTHOR_MAX_LEN = 48;
export const BOOK_CONTENT_MAX_LEN = 12000;

export const WRITE_COOLDOWN_MS = 20_000;
export const MAX_WRITES_PER_10_MIN = 6;
export const WRITE_WINDOW_10_MIN_MS = 10 * 60 * 1000;

export const REPORT_AUTO_HIDE_THRESHOLD = 3;
export const REPORT_REASON_MAX_LEN = 240;

const RATE_STORAGE_KEY = 'veylune_mod_rate_v1';
const DEVICE_ID_STORAGE_KEY = 'veylune_device_id_v1';
const LOCAL_REPORTS_STORAGE_KEY = 'veylune_local_reports_v1';

// Focused unambiguous slurs, severe harassment, violence/self-harm incitement, and spam keywords.
const BLOCKED_TERMS: readonly string[] = [
  'nigger',
  'nigga',
  'faggot',
  'fag',
  'kike',
  'chink',
  'spic',
  'wetback',
  'tranny',
  'retard',
  'retarded',
  'cunt',
  'whore',
  'slut',
  'bitch',
  'asshole',
  'motherfucker',
  'fuck',
  'fucker',
  'fucking',
  'facker',
  'fck',
  'shithead',
  'bullshit',
  'kys',
  'kill yourself',
  'kill urself',
  'hang yourself',
  'doxx',
  'swatting',
  'porn',
  'viagra',
  'crypto giveaway',
];

const URL_PATTERN =
  /\b(?:https?:\/\/|ftp:\/\/|mailto:|www\.|[a-z0-9-]{2,}\.(?:com|net|org|io|gg|me|tv|xyz|info|biz|co|app|dev|uk|ru|cn)(?:\/|\b)|\d{1,3}(?:\.\d{1,3}){3})\b/i;

const OBFUSCATED_LINK_PATTERN = /\b(?:discord\s*\.\s*gg|t\s*\.\s*me|bit\s*\.\s*ly)\b/i;

export type ModerationRejectCode =
  | 'empty'
  | 'too_short'
  | 'too_long'
  | 'link_blocked'
  | 'word_filter'
  | 'rate_limited';

export interface ModerationCheckResult {
  ok: boolean;
  code?: ModerationRejectCode;
  reason?: string;
}

export interface LocalReportState {
  counts: Record<string, number>;
  reportedIds: string[];
  hiddenIds: string[];
  reasons: Record<string, string[]>;
}

interface StoredRateLedger {
  byAccount: Record<string, number[]>;
  byDevice: Record<string, number[]>;
}

const memoryRates: StoredRateLedger = { byAccount: {}, byDevice: {} };
let memoryDeviceId: string | null = null;

function hasLocalStorage(): boolean {
  try {
    return typeof window !== 'undefined' && Boolean(window.localStorage);
  } catch {
    return false;
  }
}

/** Normalize leetspeak and punctuation so obfuscated profanity/slurs match cleanly. */
export function normalizeForModeration(input: string): string {
  return input
    .normalize('NFKD')
    .replace(/[\u0300-\u036f\u200B-\u200D\uFEFF]/g, '')
    .toLowerCase()
    .replace(/[@4]/g, 'a')
    .replace(/[0]/g, 'o')
    .replace(/[1!|]/g, 'i')
    .replace(/[3]/g, 'e')
    .replace(/[$5]/g, 's')
    .replace(/[7]/g, 't')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/(.)\1{2,}/g, '$1$1')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Return true if text contains a URL, domain, IP address, or invite link. */
export function containsBlockedLink(text: string): boolean {
  if (!text) return false;
  return URL_PATTERN.test(text) || OBFUSCATED_LINK_PATTERN.test(text);
}

/** Return the first matched blocked term or null if text passes the word filter. */
export function findBlockedTerm(text: string): string | null {
  if (!text) return null;
  const normalized = normalizeForModeration(text);
  // Also collapse runs of space-separated single letters (e.g. "f u c k") without merging real words.
  const deSpaced = normalized
    .replace(/(?:^|\s)((?:[a-z0-9]\s+){2,}[a-z0-9])(?=$|\s)/g, (_m, seq: string) => ` ${seq.replace(/\s+/g, '')}`)
    .trim();
  const candidates = deSpaced === normalized ? [normalized] : [normalized, deSpaced];
  for (const term of BLOCKED_TERMS) {
    if (term.includes(' ')) {
      if (candidates.some((c) => c.includes(term))) return term;
    } else {
      const rx = new RegExp(`(?:^|\\s)${term}(?:$|\\s)`);
      if (candidates.some((c) => rx.test(c))) return term;
    }
  }
  return null;
}

/** Validate a player-authored letter body and optional signature before save/send. */
export function validateLetterSubmission(input: {
  body: string;
  signature?: string | null;
}): ModerationCheckResult {
  const body = input.body.trim();
  const signature = (input.signature ?? '').trim();

  if (!body) {
    return { ok: false, code: 'empty', reason: 'Write a few words before sealing the letter.' };
  }
  if (body.length < LETTER_BODY_MIN_LEN) {
    return {
      ok: false,
      code: 'too_short',
      reason: `Letter must be at least ${LETTER_BODY_MIN_LEN} characters.`,
    };
  }
  if (body.length > LETTER_BODY_MAX_LEN) {
    return {
      ok: false,
      code: 'too_long',
      reason: `Letter exceeds ${LETTER_BODY_MAX_LEN} characters.`,
    };
  }
  if (signature.length > LETTER_SIGNATURE_MAX_LEN) {
    return {
      ok: false,
      code: 'too_long',
      reason: `Signature exceeds ${LETTER_SIGNATURE_MAX_LEN} characters.`,
    };
  }
  if (containsBlockedLink(body) || containsBlockedLink(signature)) {
    return {
      ok: false,
      code: 'link_blocked',
      reason: 'Links, URLs, and web addresses are not allowed in the library.',
    };
  }
  if (findBlockedTerm(body) || findBlockedTerm(signature)) {
    return {
      ok: false,
      code: 'word_filter',
      reason: 'Abusive or hateful wording was blocked by library moderation.',
    };
  }
  return { ok: true };
}

/** Validate a book rewrite submission (title, author, content). */
export function validateBookSubmission(input: {
  title: string;
  author?: string | null;
  content: string;
}): ModerationCheckResult {
  const title = input.title.trim();
  const author = (input.author ?? '').trim();
  const content = input.content.trim();

  if (!title || !content) {
    return { ok: false, code: 'empty', reason: 'Title and pages cannot be empty.' };
  }
  if (title.length > BOOK_TITLE_MAX_LEN) {
    return {
      ok: false,
      code: 'too_long',
      reason: `Book title exceeds ${BOOK_TITLE_MAX_LEN} characters.`,
    };
  }
  if (author.length > BOOK_AUTHOR_MAX_LEN) {
    return {
      ok: false,
      code: 'too_long',
      reason: `Author signature exceeds ${BOOK_AUTHOR_MAX_LEN} characters.`,
    };
  }
  if (content.length > BOOK_CONTENT_MAX_LEN) {
    return {
      ok: false,
      code: 'too_long',
      reason: `Book text exceeds ${BOOK_CONTENT_MAX_LEN} characters.`,
    };
  }
  if (containsBlockedLink(title) || containsBlockedLink(author) || containsBlockedLink(content)) {
    return {
      ok: false,
      code: 'link_blocked',
      reason: 'Links and URLs are not allowed inside library books.',
    };
  }
  if (findBlockedTerm(title) || findBlockedTerm(author) || findBlockedTerm(content)) {
    return {
      ok: false,
      code: 'word_filter',
      reason: 'Abusive wording was blocked by library moderation.',
    };
  }
  return { ok: true };
}

/** Check pure rate-limit window against prior timestamps in epoch milliseconds. */
export function evaluateSubmissionRateWindow(
  timestampsMs: readonly number[],
  nowMs: number
): ModerationCheckResult {
  const recent10m = timestampsMs.filter(
    (ts) => Number.isFinite(ts) && ts <= nowMs && nowMs - ts < WRITE_WINDOW_10_MIN_MS
  );
  const lastTs = recent10m.length > 0 ? recent10m[recent10m.length - 1] : null;
  if (lastTs !== null && nowMs - lastTs < WRITE_COOLDOWN_MS) {
    const waitSec = Math.ceil((WRITE_COOLDOWN_MS - (nowMs - lastTs)) / 1000);
    return {
      ok: false,
      code: 'rate_limited',
      reason: `Wait ${waitSec}s before leaving another inscription.`,
    };
  }
  if (recent10m.length >= MAX_WRITES_PER_10_MIN) {
    return {
      ok: false,
      code: 'rate_limited',
      reason: `Limit reached (${MAX_WRITES_PER_10_MIN} inscriptions per 10 minutes). Rest a moment.`,
    };
  }
  return { ok: true };
}

/** Anonymous random per-browser device token (no personal data or hardware fingerprinting). */
export function getOrCreateAnonymousDeviceId(): string {
  if (hasLocalStorage()) {
    const existing = window.localStorage.getItem(DEVICE_ID_STORAGE_KEY);
    if (existing) return existing;
    const created =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    window.localStorage.setItem(DEVICE_ID_STORAGE_KEY, created);
    return created;
  }
  if (!memoryDeviceId) {
    memoryDeviceId = `dev_mem_${Date.now().toString(36)}`;
  }
  return memoryDeviceId;
}

function loadRateLedger(): StoredRateLedger {
  if (!hasLocalStorage()) return memoryRates;
  try {
    const raw = window.localStorage.getItem(RATE_STORAGE_KEY);
    if (!raw) return { byAccount: {}, byDevice: {} };
    const parsed = JSON.parse(raw) as Partial<StoredRateLedger>;
    return {
      byAccount: parsed.byAccount ?? {},
      byDevice: parsed.byDevice ?? {},
    };
  } catch {
    return { byAccount: {}, byDevice: {} };
  }
}

function saveRateLedger(ledger: StoredRateLedger): void {
  if (!hasLocalStorage()) return;
  try {
    window.localStorage.setItem(RATE_STORAGE_KEY, JSON.stringify(ledger));
  } catch {
    // Ignore quota errors
  }
}

/** Enforce both per-account and per-device submission limits and record valid timestamps. */
export function checkAndRecordSubmissionRate(params: {
  accountId: string | null;
  deviceId?: string;
  nowMs?: number;
  recordOnAllow?: boolean;
}): ModerationCheckResult {
  const nowMs = params.nowMs ?? Date.now();
  const accountKey = params.accountId || 'anon_local';
  const deviceKey = params.deviceId || getOrCreateAnonymousDeviceId();
  const ledger = loadRateLedger();

  const acctHistory = (ledger.byAccount[accountKey] ?? []).filter(
    (ts) => nowMs - ts < WRITE_WINDOW_10_MIN_MS
  );
  const devHistory = (ledger.byDevice[deviceKey] ?? []).filter(
    (ts) => nowMs - ts < WRITE_WINDOW_10_MIN_MS
  );

  const acctCheck = evaluateSubmissionRateWindow(acctHistory, nowMs);
  if (!acctCheck.ok) return acctCheck;

  const devCheck = evaluateSubmissionRateWindow(devHistory, nowMs);
  if (!devCheck.ok) return devCheck;

  if (params.recordOnAllow !== false) {
    ledger.byAccount[accountKey] = [...acctHistory, nowMs];
    ledger.byDevice[deviceKey] = [...devHistory, nowMs];
    saveRateLedger(ledger);
    memoryRates.byAccount[accountKey] = ledger.byAccount[accountKey];
    memoryRates.byDevice[deviceKey] = ledger.byDevice[deviceKey];
  }
  return { ok: true };
}

export function clearLocalRateLimitsForTest(): void {
  memoryRates.byAccount = {};
  memoryRates.byDevice = {};
  if (hasLocalStorage()) {
    window.localStorage.removeItem(RATE_STORAGE_KEY);
  }
}

/** Determine whether a letter/book must be hidden by moderation flags or report threshold (>=3). */
export function shouldHideModeratedContent(reportCount = 0, isHidden = false): boolean {
  return Boolean(isHidden) || reportCount >= REPORT_AUTO_HIDE_THRESHOLD;
}

export function loadLocalReports(): LocalReportState {
  if (!hasLocalStorage()) {
    return { counts: {}, reportedIds: [], hiddenIds: [], reasons: {} };
  }
  try {
    const raw = window.localStorage.getItem(LOCAL_REPORTS_STORAGE_KEY);
    if (!raw) return { counts: {}, reportedIds: [], hiddenIds: [], reasons: {} };
    const parsed = JSON.parse(raw) as Partial<LocalReportState>;
    return {
      counts: parsed.counts ?? {},
      reportedIds: Array.isArray(parsed.reportedIds) ? parsed.reportedIds : [],
      hiddenIds: Array.isArray(parsed.hiddenIds) ? parsed.hiddenIds : [],
      reasons: parsed.reasons ?? {},
    };
  } catch {
    return { counts: {}, reportedIds: [], hiddenIds: [], reasons: {} };
  }
}

export function recordLocalReport(
  targetId: string,
  reason: string,
  allowRepeatInTest = false
): { state: LocalReportState; autoHidden: boolean; alreadyReported: boolean } {
  const prev = loadLocalReports();
  const alreadyReported = !allowRepeatInTest && prev.reportedIds.includes(targetId);
  if (alreadyReported) {
    return {
      state: prev,
      autoHidden: shouldHideModeratedContent(prev.counts[targetId] ?? 0, prev.hiddenIds.includes(targetId)),
      alreadyReported: true,
    };
  }
  const nextCount = (prev.counts[targetId] ?? 0) + 1;
  const autoHidden = shouldHideModeratedContent(nextCount, prev.hiddenIds.includes(targetId));
  const next: LocalReportState = {
    counts: { ...prev.counts, [targetId]: nextCount },
    reportedIds: prev.reportedIds.includes(targetId)
      ? prev.reportedIds
      : [...prev.reportedIds, targetId],
    hiddenIds:
      autoHidden && !prev.hiddenIds.includes(targetId)
        ? [...prev.hiddenIds, targetId]
        : prev.hiddenIds,
    reasons: {
      ...prev.reasons,
      [targetId]: [...(prev.reasons[targetId] ?? []), reason.trim().slice(0, REPORT_REASON_MAX_LEN)],
    },
  };
  if (hasLocalStorage()) {
    try {
      window.localStorage.setItem(LOCAL_REPORTS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota errors
    }
  }
  return { state: next, autoHidden, alreadyReported: false };
}

export function setLocalModerationVisibility(targetId: string, hidden: boolean): LocalReportState {
  const prev = loadLocalReports();
  const nextHidden = hidden
    ? Array.from(new Set([...prev.hiddenIds, targetId]))
    : prev.hiddenIds.filter((id) => id !== targetId);
  const nextCounts = hidden ? prev.counts : { ...prev.counts, [targetId]: 0 };
  const next: LocalReportState = {
    ...prev,
    counts: nextCounts,
    hiddenIds: nextHidden,
  };
  if (hasLocalStorage()) {
    try {
      window.localStorage.setItem(LOCAL_REPORTS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota errors
    }
  }
  return next;
}

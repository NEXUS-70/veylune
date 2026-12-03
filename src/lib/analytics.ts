export const ANALYTICS_OPTIN_STORAGE_KEY = 'veylune_analytics_optin_v1';
export const ANALYTICS_LOG_STORAGE_KEY = 'veylune_analytics_events_v1';
export const MAX_ANALYTICS_EVENTS = 48;

export type AnalyticsEventName =
  | 'session_start'
  | 'first_letter_read'
  | 'first_blessing'
  | 'first_task_done'
  | 'letter_written'
  | 'session_end';

export type AnalyticsPrimitive = string | number | boolean;

export interface AnalyticsEventRecord {
  event: AnalyticsEventName;
  elapsedSec: number;
  props: Record<string, AnalyticsPrimitive>;
}

const DISALLOWED_PII_KEYS =
  /email|phone|name|user_?id|device_?id|account|ip|address|signature|body|content|author|token|secret/i;

const memoryEvents: AnalyticsEventRecord[] = [];
let sessionStartMs: number | null = null;
let emittedMilestones = new Set<AnalyticsEventName>();
let lettersWrittenSessionCount = 0;

function hasStorage(): boolean {
  try {
    return typeof window !== 'undefined' && Boolean(window.localStorage);
  } catch {
    return false;
  }
}

export function isAnalyticsEnabled(): boolean {
  if (!hasStorage()) return false;
  return window.localStorage.getItem(ANALYTICS_OPTIN_STORAGE_KEY) === 'true';
}

export function setAnalyticsEnabled(enabled: boolean): void {
  if (!hasStorage()) return;
  try {
    window.localStorage.setItem(ANALYTICS_OPTIN_STORAGE_KEY, enabled ? 'true' : 'false');
    if (!enabled) {
      window.localStorage.removeItem(ANALYTICS_LOG_STORAGE_KEY);
      memoryEvents.length = 0;
    }
  } catch {
    // Ignore storage quota errors
  }
}

/** Strict privacy guard: reject any PII-like keys, email addresses, or URLs. */
export function containsPersonalData(props: Record<string, unknown>): boolean {
  for (const [key, val] of Object.entries(props)) {
    if (DISALLOWED_PII_KEYS.test(key)) return true;
    if (typeof val === 'string') {
      if (val.includes('@') || /https?:\/\//i.test(val)) return true;
    }
  }
  return false;
}

export function getAnalyticsEvents(): AnalyticsEventRecord[] {
  if (hasStorage()) {
    try {
      const raw = window.localStorage.getItem(ANALYTICS_LOG_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed as AnalyticsEventRecord[];
      }
    } catch {
      // Fall back to memory copy
    }
  }
  return [...memoryEvents];
}

export function resetAnalyticsSessionForTest(): void {
  sessionStartMs = null;
  emittedMilestones = new Set();
  lettersWrittenSessionCount = 0;
  memoryEvents.length = 0;
  if (hasStorage()) {
    window.localStorage.removeItem(ANALYTICS_LOG_STORAGE_KEY);
  }
}

export function markAnalyticsSessionStart(
  props: { qualityPreset?: string; scareIntensity?: string } = {},
  nowMs = Date.now(),
  forceInTest = false
): AnalyticsEventRecord | null {
  if (!forceInTest && !isAnalyticsEnabled()) return null;
  if (sessionStartMs === null) {
    sessionStartMs = nowMs;
  }
  if (emittedMilestones.has('session_start')) return null;
  emittedMilestones.add('session_start');
  return emitAnalyticsEvent('session_start', props, nowMs, forceInTest);
}

export function emitAnalyticsEvent(
  event: AnalyticsEventName,
  props: Record<string, AnalyticsPrimitive> = {},
  nowMs = Date.now(),
  forceInTest = false
): AnalyticsEventRecord | null {
  if (!forceInTest && !isAnalyticsEnabled()) return null;
  if (containsPersonalData(props)) {
    throw new Error('Rejected analytics payload containing disallowed personal data fields.');
  }

  const onceOnly =
    event === 'session_start' ||
    event === 'first_letter_read' ||
    event === 'first_blessing' ||
    event === 'first_task_done';

  if (onceOnly && event !== 'session_start') {
    if (emittedMilestones.has(event)) return null;
    emittedMilestones.add(event);
  }

  if (event === 'letter_written') {
    lettersWrittenSessionCount += 1;
    props = { ...props, lettersThisSession: lettersWrittenSessionCount };
  }

  if (sessionStartMs === null) sessionStartMs = nowMs;
  const elapsedSec = Math.max(0, Math.round(((nowMs - sessionStartMs) / 1000) * 10) / 10);
  const record: AnalyticsEventRecord = {
    event,
    elapsedSec,
    props,
  };

  memoryEvents.push(record);
  if (memoryEvents.length > MAX_ANALYTICS_EVENTS) {
    memoryEvents.splice(0, memoryEvents.length - MAX_ANALYTICS_EVENTS);
  }

  if (hasStorage()) {
    try {
      window.localStorage.setItem(ANALYTICS_LOG_STORAGE_KEY, JSON.stringify(memoryEvents));
    } catch {
      // Ignore quota errors
    }
  }
  return record;
}

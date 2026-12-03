import type { Letter, NewLetterInput, WorldStateRecord } from './supabase';

export const COMMUNITY_SYNC_STORAGE_KEY = 'veylune_community_sync_v1';
export const COMMUNITY_SYNC_CHANNEL = 'veylune_community_channel_v1';

export const GIFT_CANDLE_OBJECT_PREFIX = 'gift_candle:';
export const ECHO_CHAIR_PREFIX = 'echo_chair:';
export const ECHO_STEP_PREFIX = 'echo_step:';
export const GIFT_CANDLE_WARMTH_SEC = 90;

export const TIME_CAPSULE_OPTIONS: ReadonlyArray<{
  id: string;
  label: string;
  hours: number | null;
}> = [
  { id: 'permanent', label: 'Permanent (never expires)', hours: null },
  { id: '1h', label: '1 hour time-capsule', hours: 1 },
  { id: '24h', label: '24 hour time-capsule', hours: 24 },
  { id: '7d', label: '7 day time-capsule', hours: 24 * 7 },
  { id: '30d', label: '30 day time-capsule', hours: 24 * 30 },
];

export interface RoomEchoRecord {
  id: string;
  kind: 'footstep' | 'chair';
  cx: number;
  floor: number;
  cz: number;
  chairId?: string;
  createdAt: number;
}

export interface GiftCandleRecord {
  id: string;
  cx: number;
  floor: number;
  cz: number;
  letterId?: string;
  active: boolean;
  createdAt: number;
}

export interface SharedCommunitySnapshot {
  letters: Letter[];
  giftCandles: GiftCandleRecord[];
  echoes: RoomEchoRecord[];
}

const MAX_SHARED_LETTERS = 128;
const MAX_SHARED_GIFTS = 64;
const MAX_SHARED_ECHOES = 64;

function hasStorage(): boolean {
  try {
    return typeof window !== 'undefined' && Boolean(window.localStorage);
  } catch {
    return false;
  }
}

export function computeExpiresAtIso(hours: number | null, nowMs = Date.now()): string | null {
  if (hours === null || !Number.isFinite(hours) || hours <= 0) return null;
  return new Date(nowMs + hours * 3600 * 1000).toISOString();
}

export function isTimeCapsuleExpired(expiresAt?: string | null, nowMs = Date.now()): boolean {
  if (!expiresAt) return false;
  const ts = Date.parse(expiresAt);
  if (!Number.isFinite(ts)) return false;
  return ts <= nowMs;
}

export function shortLetterRef(id: string): string {
  return id.replace(/[^a-zA-Z0-9]/g, '').slice(-8) || id.slice(0, 8);
}

/** Encode a concise reply header so replies work natively inside letters.body without schema changes. */
export function encodeReplyBody(
  parentLetterId: string,
  parentSignature: string | null | undefined,
  replyBody: string
): string {
  const sig = (parentSignature || 'Anonymous').trim().slice(0, 32);
  const ref = shortLetterRef(parentLetterId);
  return `[Reply to ${sig} #${ref}]\n${replyBody.trim()}`;
}

export function parseReplyEnvelope(body: string): {
  isReply: boolean;
  parentRef: string | null;
  replyToName: string | null;
  cleanBody: string;
} {
  const m = body.match(/^\[Reply to ([^\n#\]]+?)\s+#([a-zA-Z0-9]+)\]\n([\s\S]*)$/);
  if (!m) {
    return { isReply: false, parentRef: null, replyToName: null, cleanBody: body };
  }
  return {
    isReply: true,
    replyToName: m[1].trim(),
    parentRef: m[2],
    cleanBody: m[3],
  };
}

export function isReplyToLetter(candidate: Letter, parentLetterId: string): boolean {
  const env = parseReplyEnvelope(candidate.body);
  return env.isReply && env.parentRef === shortLetterRef(parentLetterId);
}

/** Place a reply parchment right beside the parent letter. */
export function computeReplyPlacement(parent: Pick<Letter, 'pos_x' | 'pos_y' | 'pos_z' | 'rot_x' | 'rot_y' | 'rot_z' | 'placement_type'>): {
  position: [number, number, number];
  rotation: [number, number, number];
  placementType: 'surface' | 'floating';
} {
  return {
    position: [parent.pos_x + 0.42, parent.pos_y, parent.pos_z + 0.14],
    rotation: [parent.rot_x, parent.rot_y + 0.14, parent.rot_z],
    placementType: parent.placement_type,
  };
}

export function makeGiftCandleObjectId(cx: number, floor: number, cz: number, letterId?: string): string {
  return letterId
    ? `${GIFT_CANDLE_OBJECT_PREFIX}ltr_${shortLetterRef(letterId)}`
    : `${GIFT_CANDLE_OBJECT_PREFIX}${cx}_f${floor}_${cz}`;
}

export function makeEchoChairObjectId(chairId: string): string {
  return `${ECHO_CHAIR_PREFIX}${chairId}`;
}

export function makeEchoStepObjectId(cx: number, floor: number, cz: number): string {
  return `${ECHO_STEP_PREFIX}${cx}_f${floor}_${cz}`;
}

export function parseCommunityWorldStates(records: readonly WorldStateRecord[]): {
  giftCandles: GiftCandleRecord[];
  echoes: RoomEchoRecord[];
} {
  const giftCandles: GiftCandleRecord[] = [];
  const echoes: RoomEchoRecord[] = [];
  const now = Date.now();

  for (const r of records) {
    const floor = r.chunk_y ?? 0;
    if (r.object_id.startsWith(GIFT_CANDLE_OBJECT_PREFIX)) {
      giftCandles.push({
        id: r.object_id,
        cx: r.chunk_x,
        floor,
        cz: r.chunk_z,
        active: Boolean(r.state),
        createdAt: r.updated_at ? Date.parse(r.updated_at) || now : now,
      });
    } else if (r.object_id.startsWith(ECHO_CHAIR_PREFIX) && r.state) {
      echoes.push({
        id: r.object_id,
        kind: 'chair',
        cx: r.chunk_x,
        floor,
        cz: r.chunk_z,
        chairId: r.object_id.slice(ECHO_CHAIR_PREFIX.length),
        createdAt: r.updated_at ? Date.parse(r.updated_at) || now : now,
      });
    } else if (r.object_id.startsWith(ECHO_STEP_PREFIX) && r.state) {
      echoes.push({
        id: r.object_id,
        kind: 'footstep',
        cx: r.chunk_x,
        floor,
        cz: r.chunk_z,
        createdAt: r.updated_at ? Date.parse(r.updated_at) || now : now,
      });
    }
  }
  return { giftCandles, echoes };
}

export function loadSharedCommunitySnapshot(nowMs = Date.now()): SharedCommunitySnapshot {
  if (!hasStorage()) {
    return { letters: [], giftCandles: [], echoes: [] };
  }
  try {
    const raw = window.localStorage.getItem(COMMUNITY_SYNC_STORAGE_KEY);
    if (!raw) return { letters: [], giftCandles: [], echoes: [] };
    const parsed = JSON.parse(raw) as Partial<SharedCommunitySnapshot>;
    const letters = Array.isArray(parsed.letters)
      ? parsed.letters.filter((l) => !isTimeCapsuleExpired(l.expires_at, nowMs))
      : [];
    const giftCandles = Array.isArray(parsed.giftCandles) ? parsed.giftCandles : [];
    const echoes = Array.isArray(parsed.echoes) ? parsed.echoes : [];
    return { letters, giftCandles, echoes };
  } catch {
    return { letters: [], giftCandles: [], echoes: [] };
  }
}

function broadcastCommunityUpdate(): void {
  if (typeof window === 'undefined') return;
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const bc = new BroadcastChannel(COMMUNITY_SYNC_CHANNEL);
      bc.postMessage({ type: 'sync' });
      bc.close();
    }
  } catch {
    // Ignore channel errors
  }
}

export function writeSharedCommunitySnapshot(snap: SharedCommunitySnapshot): void {
  if (!hasStorage()) return;
  try {
    const pruned: SharedCommunitySnapshot = {
      letters: snap.letters
        .filter((l) => !isTimeCapsuleExpired(l.expires_at))
        .slice(-MAX_SHARED_LETTERS),
      giftCandles: snap.giftCandles.slice(-MAX_SHARED_GIFTS),
      echoes: snap.echoes.slice(-MAX_SHARED_ECHOES),
    };
    window.localStorage.setItem(COMMUNITY_SYNC_STORAGE_KEY, JSON.stringify(pruned));
    broadcastCommunityUpdate();
  } catch {
    // Ignore quota errors
  }
}

export function publishSharedLetter(letter: Letter): void {
  const snap = loadSharedCommunitySnapshot();
  const next = snap.letters.filter((l) => l.id !== letter.id);
  next.push(letter);
  writeSharedCommunitySnapshot({ ...snap, letters: next });
}

export function publishSharedGiftCandle(gift: GiftCandleRecord): void {
  const snap = loadSharedCommunitySnapshot();
  const next = snap.giftCandles.filter((g) => g.id !== gift.id);
  next.push(gift);
  writeSharedCommunitySnapshot({ ...snap, giftCandles: next });
}

export function publishSharedEcho(echo: RoomEchoRecord): void {
  const snap = loadSharedCommunitySnapshot();
  const next = snap.echoes.filter((e) => e.id !== echo.id);
  next.push(echo);
  writeSharedCommunitySnapshot({ ...snap, echoes: next });
}

export function subscribeCommunityCrossSession(onSync: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const onStorage = (e: StorageEvent) => {
    if (e.key === COMMUNITY_SYNC_STORAGE_KEY) onSync();
  };
  window.addEventListener('storage', onStorage);

  let bc: BroadcastChannel | null = null;
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      bc = new BroadcastChannel(COMMUNITY_SYNC_CHANNEL);
      bc.onmessage = () => onSync();
    }
  } catch {
    bc = null;
  }

  return () => {
    window.removeEventListener('storage', onStorage);
    bc?.close();
  };
}

export type NewLetterWithCapsule = NewLetterInput & { expiresAt?: string | null };

import {
  CHUNK_SIZE,
  PLAYER_STAND_HEIGHT,
  getChunkCoords,
  getChunkLayout,
  hasLineOfSightXZ,
  isWorldBlocked,
} from './world';

export type DirectorState = 'Calm' | 'Unease' | 'Stalk' | 'Peak' | 'Relief';
export type ScareTier = 'tier1' | 'tier2' | 'tier3' | 'tier4' | 'hell';
export type HauntingKind = 'shadow' | 'eyes';
export type HauntingTier = 1 | 2;
export type HauntingDismissReason =
  | 'looked_away'
  | 'direct_view'
  | 'too_close'
  | 'expired'
  | 'blocked';

export const DIRECTOR_TICK_SEC = 0.1;
export const DIRECTOR_MAX_TOKENS = 12;
export const DIRECTOR_EVENT_LOG_LIMIT = 10;
export const DEFAULT_DIRECTOR_SEED = 0x5645594c;
export const HAUNTING_MIN_DIST_M = 8;
export const HAUNTING_MAX_DIST_M = 14;
export const HAUNTING_MIN_ANGLE_RAD = (40 * Math.PI) / 180;
export const HAUNTING_MAX_ANGLE_RAD = (70 * Math.PI) / 180;
export const HAUNTING_ROOM_GRACE_SEC = 4;
export const HAUNTING_MAX_LIFETIME_SEC = 14;
const TIME_EPSILON = 1e-6;

export const STATE_MIN_DURATION_SEC = {
  Calm: 40,
  Unease: 30,
  Stalk: 45,
  PeakMin: 6,
  PeakMax: 20,
  ReliefMin: 45,
  ReliefMax: 90,
} as const;

export const TOKEN_REFILL_INTERVAL_SEC: Record<DirectorState, number> = {
  Calm: 0,
  Unease: 40,
  Stalk: 25,
  Peak: 0,
  Relief: 0,
};

export const SCARE_COSTS: Record<ScareTier, number> = {
  tier1: 1,
  tier2: 3,
  tier3: 6,
  tier4: 10,
  hell: 12,
};

export const SCARE_COOLDOWN_SEC: Record<ScareTier, number> = {
  tier1: 20,
  tier2: 90,
  tier3: 240,
  tier4: 420,
  hell: 480,
};

export const HELL_MIN_SESSION_SEC = 720;
export const POST_PEAK_CONTACT_LOCK_SEC = 60;
export const QUIET_TIME_THRESHOLD_SEC = 90;

export interface DirectorCooldowns {
  tier1: number;
  tier2: number;
  tier3: number;
  tier4: number;
  hell: number;
  postPeakContact: number;
}

export interface DirectorKnobs {
  dreadGainMultiplier: number;
  cooldownMultiplier: number;
  contactChance: number;
  peakLengthSec: number;
  depthSlope: number;
}

export const DEFAULT_DIRECTOR_KNOBS: DirectorKnobs = {
  dreadGainMultiplier: 1.0,
  cooldownMultiplier: 1.0,
  contactChance: 0.3,
  peakLengthSec: 12,
  depthSlope: 2,
};

export type DreadSignalEventKind =
  | 'hard_landing'
  | 'rule_broken'
  | 'eerie_letter'
  | 'task_done'
  | 'set_piece';

export interface DreadSignalsInput {
  candleLit: boolean;
  flameLevel?: number;
  waxLevel?: number;
  roomHasLights: boolean;
  roomLitCount: number;
  nearestLitLightDist: number;
  sprinting: boolean;
  seated: boolean;
  floor?: number;
  activeWards?: number;
  markedObjectDist?: number;
  markedObjectLineOfSight?: boolean;
  playerX?: number;
  playerZ?: number;
  playerYaw?: number;
  chunkX?: number;
  chunkZ?: number;
  canSpawnHaunting?: boolean;
}

export interface ActiveHaunting {
  id: string;
  tier: HauntingTier;
  kind: HauntingKind;
  x: number;
  y: number;
  z: number;
  spawnedAt: number;
  lookedAt: boolean;
  seed: number;
}

export interface DirectorSignalSummary {
  candleDark: boolean;
  roomLit: boolean;
  roomDark: boolean;
  lowWax: boolean;
  sprinting: boolean;
  seated: boolean;
  farFromLight: boolean;
  markedNear: boolean;
  markedCloseLos: boolean;
  quietTimeActive: boolean;
  minDread: number;
  raisePerSec: number;
  lowerPerSec: number;
  netPerSec: number;
}

export interface DirectorEventLogEntry {
  timeSec: number;
  type: 'state' | 'signal' | 'scare' | 'forced';
  message: string;
  dread: number;
  state: DirectorState;
}

export interface RoomLightingStatus {
  roomHasLights: boolean;
  roomLitCount: number;
  roomTotalLights: number;
  nearestLitLightDist: number;
}

export interface DreadDirectorEngine {
  dread: number;
  state: DirectorState;
  tokens: number;
  cooldowns: DirectorCooldowns;
  knobs: DirectorKnobs;
  sessionTimeSec: number;
  stateTimeSec: number;
  timeSinceLastEventSec: number;
  tokenRefillSec: number;
  peakTargetSec: number;
  lastSignals: DirectorSignalSummary;
  events: DirectorEventLogEntry[];
  dedupeKeys: Set<string>;
  rngState: number;
  activeHaunting: ActiveHaunting | null;
  lastHauntingKind: HauntingKind | null;
  hauntingSeq: number;
  hasCurrentChunk: boolean;
  currentChunkX: number;
  currentChunkZ: number;
  hasPreviousChunk: boolean;
  previousChunkX: number;
  previousChunkZ: number;
  timeInRoomSec: number;
}

export function createDefaultCooldowns(): DirectorCooldowns {
  return {
    tier1: 0,
    tier2: 0,
    tier3: 0,
    tier4: 0,
    hell: 0,
    postPeakContact: 0,
  };
}

export function createEmptySignalSummary(): DirectorSignalSummary {
  return {
    candleDark: false,
    roomLit: true,
    roomDark: false,
    lowWax: false,
    sprinting: false,
    seated: false,
    farFromLight: false,
    markedNear: false,
    markedCloseLos: false,
    quietTimeActive: false,
    minDread: 0,
    raisePerSec: 0,
    lowerPerSec: 0,
    netPerSec: 0,
  };
}

export function createDreadDirector(
  knobs: Partial<DirectorKnobs> = {},
  seed: number = DEFAULT_DIRECTOR_SEED
): DreadDirectorEngine {
  const mergedKnobs: DirectorKnobs = {
    ...DEFAULT_DIRECTOR_KNOBS,
    ...knobs,
  };
  const normalizedSeed = (seed >>> 0) || DEFAULT_DIRECTOR_SEED;
  return {
    dread: 0,
    state: 'Calm',
    tokens: 0,
    cooldowns: createDefaultCooldowns(),
    knobs: mergedKnobs,
    sessionTimeSec: 0,
    stateTimeSec: 0,
    timeSinceLastEventSec: 0,
    tokenRefillSec: 0,
    peakTargetSec: clampPeakLength(mergedKnobs.peakLengthSec),
    lastSignals: createEmptySignalSummary(),
    events: [],
    dedupeKeys: new Set<string>(),
    rngState: normalizedSeed,
    activeHaunting: null,
    lastHauntingKind: null,
    hauntingSeq: 0,
    hasCurrentChunk: false,
    currentChunkX: 0,
    currentChunkZ: 0,
    hasPreviousChunk: false,
    previousChunkX: 0,
    previousChunkZ: 0,
    timeInRoomSec: 0,
  };
}

/** Deterministic seeded PRNG (Mulberry32) in [0, 1). */
export function nextDirectorRandom(engine: DreadDirectorEngine): number {
  let t = (engine.rngState = (engine.rngState + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function clampPeakLength(seconds: number): number {
  if (!Number.isFinite(seconds)) return DEFAULT_DIRECTOR_KNOBS.peakLengthSec;
  return Math.max(
    STATE_MIN_DURATION_SEC.PeakMin,
    Math.min(STATE_MIN_DURATION_SEC.PeakMax, seconds)
  );
}

function clampDread(value: number, minDread: number): number {
  if (!Number.isFinite(value)) return minDread;
  return Math.max(minDread, Math.min(100, value));
}

export function computeDepthMinDread(floor = 0, depthSlope = 2): number {
  const depth = Math.max(0, -floor);
  return Math.min(25, depth * depthSlope);
}

function pushEvent(
  engine: DreadDirectorEngine,
  type: DirectorEventLogEntry['type'],
  message: string
): void {
  engine.events.push({
    timeSec: Math.round(engine.sessionTimeSec * 10) / 10,
    type,
    message,
    dread: Math.round(engine.dread * 10) / 10,
    state: engine.state,
  });
  if (engine.events.length > DIRECTOR_EVENT_LOG_LIMIT) {
    engine.events.splice(0, engine.events.length - DIRECTOR_EVENT_LOG_LIMIT);
  }
}

function transitionState(
  engine: DreadDirectorEngine,
  nextState: DirectorState,
  reason: string,
  eventType: DirectorEventLogEntry['type'] = 'state'
): void {
  if (engine.state === nextState) return;
  const prev = engine.state;
  engine.state = nextState;
  engine.stateTimeSec = 0;
  if (nextState === 'Peak') {
    engine.peakTargetSec = clampPeakLength(engine.knobs.peakLengthSec);
    engine.timeSinceLastEventSec = 0;
  }
  if (prev === 'Peak' && nextState === 'Relief') {
    engine.cooldowns.postPeakContact = Math.max(
      engine.cooldowns.postPeakContact,
      POST_PEAK_CONTACT_LOCK_SEC * engine.knobs.cooldownMultiplier
    );
  }
  if (nextState === 'Calm' || nextState === 'Peak' || nextState === 'Relief') {
    engine.tokenRefillSec = 0;
  }
  if (nextState === 'Calm' || nextState === 'Relief') {
    engine.activeHaunting = null;
  }
  pushEvent(engine, eventType, `${prev} -> ${nextState} (${reason})`);
}

/**
 * Evaluates continuous raise and lower rates into `out` without allocating.
 */
export function evaluateSignals(
  input: DreadSignalsInput,
  state: DirectorState,
  timeSinceLastEventSec: number,
  knobs: DirectorKnobs,
  out: DirectorSignalSummary
): DirectorSignalSummary {
  const flame = input.flameLevel ?? (input.candleLit ? 1 : 0);
  const wax = input.waxLevel ?? 1;
  const candleDark = !input.candleLit || flame < 0.3;
  const roomLit = input.roomLitCount > 0;
  const roomDark = input.roomHasLights && input.roomLitCount === 0;
  const lowWax = wax < 0.2;
  const farFromLight = input.nearestLitLightDist > 12;
  const markedDist = input.markedObjectDist ?? Infinity;
  const markedCloseLos = markedDist <= 3 && Boolean(input.markedObjectLineOfSight);
  const markedNear = !markedCloseLos && markedDist <= 6;
  const quietTimeActive = timeSinceLastEventSec >= QUIET_TIME_THRESHOLD_SEC;
  const minDread = computeDepthMinDread(input.floor ?? 0, knobs.depthSlope);

  let rawRaise = 0;
  if (candleDark) rawRaise += 1.2;
  if (roomDark) rawRaise += 0.8;
  if (lowWax) rawRaise += 0.5;
  if (input.sprinting) rawRaise += 2.0;
  if (farFromLight) rawRaise += 0.6;
  if (markedCloseLos) rawRaise += 6.0;
  else if (markedNear) rawRaise += 3.0;

  const raisePerSec = rawRaise * knobs.dreadGainMultiplier;

  let lowerPerSec = 0;
  if (roomLit) lowerPerSec += 1.5;
  if (input.seated) lowerPerSec += 3.0;
  const wardReduction = Math.min(3, Math.max(0, input.activeWards ?? 0));
  lowerPerSec += wardReduction;
  if (quietTimeActive) lowerPerSec += 0.5;
  if (state === 'Relief') lowerPerSec += 4.0;

  out.candleDark = candleDark;
  out.roomLit = roomLit;
  out.roomDark = roomDark;
  out.lowWax = lowWax;
  out.sprinting = input.sprinting;
  out.seated = input.seated;
  out.farFromLight = farFromLight;
  out.markedNear = markedNear;
  out.markedCloseLos = markedCloseLos;
  out.quietTimeActive = quietTimeActive;
  out.minDread = minDread;
  out.raisePerSec = raisePerSec;
  out.lowerPerSec = lowerPerSec;
  out.netPerSec = raisePerSec - lowerPerSec;
  return out;
}

/**
 * Advances the Dread Director by `dt` seconds (typically 0.1 s at 10 Hz).
 */
export function stepDreadDirector(
  engine: DreadDirectorEngine,
  input: DreadSignalsInput,
  dt: number
): void {
  if (!Number.isFinite(dt) || dt <= 0) return;

  engine.sessionTimeSec += dt;
  engine.stateTimeSec += dt;
  engine.timeSinceLastEventSec += dt;

  // Decrement active cooldowns
  const cd = engine.cooldowns;
  if (cd.tier1 > 0) cd.tier1 = Math.max(0, cd.tier1 - dt);
  if (cd.tier2 > 0) cd.tier2 = Math.max(0, cd.tier2 - dt);
  if (cd.tier3 > 0) cd.tier3 = Math.max(0, cd.tier3 - dt);
  if (cd.tier4 > 0) cd.tier4 = Math.max(0, cd.tier4 - dt);
  if (cd.hell > 0) cd.hell = Math.max(0, cd.hell - dt);
  if (cd.postPeakContact > 0) cd.postPeakContact = Math.max(0, cd.postPeakContact - dt);

  // Evaluate continuous signals and update dread
  const sig = evaluateSignals(
    input,
    engine.state,
    engine.timeSinceLastEventSec,
    engine.knobs,
    engine.lastSignals
  );
  engine.dread = clampDread(engine.dread + sig.netPerSec * dt, sig.minDread);

  // Refill scare tokens in Unease (1 / 40s) and Stalk (1 / 25s)
  const refillInterval = TOKEN_REFILL_INTERVAL_SEC[engine.state];
  if (refillInterval > 0 && engine.tokens < DIRECTOR_MAX_TOKENS) {
    engine.tokenRefillSec += dt;
    while (
      engine.tokenRefillSec + TIME_EPSILON >= refillInterval &&
      engine.tokens < DIRECTOR_MAX_TOKENS
    ) {
      engine.tokenRefillSec = Math.max(0, engine.tokenRefillSec - refillInterval);
      engine.tokens += 1;
    }
    if (engine.tokens >= DIRECTOR_MAX_TOKENS) {
      engine.tokenRefillSec = 0;
    }
  } else {
    engine.tokenRefillSec = 0;
  }

  // Evaluate state machine transitions
  switch (engine.state) {
    case 'Calm': {
      // Calm reaches Peak only via scripted set piece or broken rule; normal rise moves to Unease.
      if (engine.stateTimeSec + TIME_EPSILON >= STATE_MIN_DURATION_SEC.Calm && engine.dread > 25) {
        transitionState(engine, 'Unease', 'dread > 25');
      }
      break;
    }
    case 'Unease': {
      if (engine.stateTimeSec + TIME_EPSILON >= STATE_MIN_DURATION_SEC.Unease) {
        if (engine.dread >= 75) {
          transitionState(engine, 'Peak', 'dread >= 75');
        } else if (engine.dread > 50) {
          transitionState(engine, 'Stalk', 'dread > 50');
        } else if (engine.dread < 25) {
          transitionState(engine, 'Calm', 'dread < 25');
        }
      }
      break;
    }
    case 'Stalk': {
      if (engine.stateTimeSec + TIME_EPSILON >= STATE_MIN_DURATION_SEC.Stalk) {
        if (engine.dread >= 75) {
          transitionState(engine, 'Peak', 'dread >= 75');
        } else if (engine.dread < 50) {
          transitionState(engine, 'Unease', 'dread < 50');
        }
      }
      break;
    }
    case 'Peak': {
      if (engine.stateTimeSec + TIME_EPSILON >= engine.peakTargetSec) {
        transitionState(engine, 'Relief', 'peak complete');
      }
      break;
    }
    case 'Relief': {
      const recovered =
        engine.stateTimeSec + TIME_EPSILON >= STATE_MIN_DURATION_SEC.ReliefMin &&
        (engine.dread < 25 || engine.dread <= sig.minDread);
      const timedOut = engine.stateTimeSec + TIME_EPSILON >= STATE_MIN_DURATION_SEC.ReliefMax;
      if (recovered || timedOut) {
        const next = engine.dread <= 25 ? 'Calm' : 'Unease';
        transitionState(engine, next, recovered ? 'recovered' : 'relief max');
      }
      break;
    }
  }

  // Track room residency for the 4 s entry grace & previous-room exclusion rules.
  const px = input.playerX ?? 0;
  const pz = input.playerZ ?? 0;
  const playerYaw = input.playerYaw ?? 0;
  const derivedChunk =
    input.chunkX !== undefined && input.chunkZ !== undefined
      ? null
      : getChunkCoords(px, 0, pz);
  const cx = input.chunkX ?? derivedChunk!.cx;
  const cz = input.chunkZ ?? derivedChunk!.cz;

  if (!engine.hasCurrentChunk) {
    engine.hasCurrentChunk = true;
    engine.currentChunkX = cx;
    engine.currentChunkZ = cz;
    engine.timeInRoomSec = dt;
  } else if (cx !== engine.currentChunkX || cz !== engine.currentChunkZ) {
    engine.previousChunkX = engine.currentChunkX;
    engine.previousChunkZ = engine.currentChunkZ;
    engine.hasPreviousChunk = true;
    engine.currentChunkX = cx;
    engine.currentChunkZ = cz;
    engine.timeInRoomSec = 0;
  } else {
    engine.timeInRoomSec += dt;
  }

  const allowHaunting = (input.canSpawnHaunting ?? true) && !input.seated;
  if (engine.activeHaunting !== null) {
    const expiredInEngine =
      engine.sessionTimeSec - engine.activeHaunting.spawnedAt > HAUNTING_MAX_LIFETIME_SEC + 0.5;
    if (
      !allowHaunting ||
      engine.state === 'Calm' ||
      engine.state === 'Relief' ||
      expiredInEngine
    ) {
      engine.activeHaunting = null;
    }
  } else if (allowHaunting && engine.timeInRoomSec + TIME_EPSILON >= HAUNTING_ROOM_GRACE_SEC) {
    trySpawnHaunting(engine, px, pz, playerYaw);
  }
}

/**
 * Applies a one-shot signal impulse (+4 hard landing, +15 rule broken, +8 eerie letter, -25 task done, set piece).
 */
export function applyDreadSignal(
  engine: DreadDirectorEngine,
  kind: DreadSignalEventKind,
  note?: string,
  dedupeKey?: string
): boolean {
  if (dedupeKey) {
    if (engine.dedupeKeys.has(dedupeKey)) return false;
    engine.dedupeKeys.add(dedupeKey);
  }

  const minDread = engine.lastSignals.minDread;
  const gainMult = engine.knobs.dreadGainMultiplier;

  switch (kind) {
    case 'hard_landing': {
      engine.dread = clampDread(engine.dread + 4 * gainMult, minDread);
      pushEvent(engine, 'signal', note ?? 'Hard landing (+4)');
      return true;
    }
    case 'eerie_letter': {
      engine.dread = clampDread(engine.dread + 8 * gainMult, minDread);
      pushEvent(engine, 'signal', note ?? 'Eerie letter (+8)');
      return true;
    }
    case 'task_done': {
      engine.dread = clampDread(engine.dread - 25, minDread);
      pushEvent(engine, 'signal', note ?? 'Task done (-25)');
      return true;
    }
    case 'rule_broken': {
      engine.dread = clampDread(engine.dread + 15 * gainMult, minDread);
      pushEvent(engine, 'signal', note ?? 'Rule broken (+15)');
      if (engine.state !== 'Peak') {
        transitionState(engine, 'Peak', note ?? 'rule broken');
      }
      return true;
    }
    case 'set_piece': {
      pushEvent(engine, 'signal', note ?? 'Set piece');
      if (engine.state !== 'Peak') {
        transitionState(engine, 'Peak', note ?? 'set piece');
      }
      return true;
    }
  }
}

/**
 * Forces the director into a target state for F3 debug testing.
 */
export function forceDirectorState(
  engine: DreadDirectorEngine,
  targetState: DirectorState
): void {
  const minDread = engine.lastSignals.minDread;
  if (targetState === 'Calm' && engine.dread > 25) {
    engine.dread = Math.max(minDread, 15);
  } else if (targetState === 'Unease' && (engine.dread <= 25 || engine.dread > 50)) {
    engine.dread = Math.max(minDread, 35);
  } else if (targetState === 'Stalk' && (engine.dread <= 50 || engine.dread >= 75)) {
    engine.dread = Math.max(minDread, 62);
  } else if (targetState === 'Peak' && engine.dread < 75) {
    engine.dread = 80;
  }

  if (targetState === 'Calm' || targetState === 'Relief') {
    engine.activeHaunting = null;
  }

  if (engine.state === targetState) {
    engine.stateTimeSec = 0;
    if (targetState === 'Peak') {
      engine.peakTargetSec = clampPeakLength(engine.knobs.peakLengthSec);
    }
    pushEvent(engine, 'forced', `Forced ${targetState}`);
    return;
  }
  transitionState(engine, targetState, 'debug force', 'forced');
}

export function canTriggerScare(engine: DreadDirectorEngine, tier: ScareTier): boolean {
  if (engine.tokens < SCARE_COSTS[tier]) return false;
  const cd = engine.cooldowns;

  switch (tier) {
    case 'tier1':
      return cd.tier1 <= 0 && (engine.state === 'Unease' || engine.state === 'Stalk');
    case 'tier2':
      return cd.tier2 <= 0 && (engine.state === 'Stalk' || engine.state === 'Peak');
    case 'tier3':
      return (
        cd.tier3 <= 0 &&
        ((engine.state === 'Stalk' && engine.dread > 60) || engine.state === 'Peak')
      );
    case 'tier4':
      return (
        engine.knobs.contactChance > 0 &&
        cd.tier4 <= 0 &&
        cd.postPeakContact <= 0 &&
        (engine.state === 'Stalk' || engine.state === 'Peak')
      );
    case 'hell':
      return (
        cd.hell <= 0 &&
        engine.sessionTimeSec >= HELL_MIN_SESSION_SEC &&
        engine.state === 'Peak'
      );
  }
}

export function consumeScareBudget(
  engine: DreadDirectorEngine,
  tier: ScareTier,
  note?: string
): boolean {
  if (!canTriggerScare(engine, tier)) return false;
  engine.tokens = Math.max(0, engine.tokens - SCARE_COSTS[tier]);
  const cdSec = SCARE_COOLDOWN_SEC[tier] * engine.knobs.cooldownMultiplier;
  engine.cooldowns[tier] = cdSec;
  engine.timeSinceLastEventSec = 0;
  pushEvent(engine, 'scare', note ?? `${tier} (-${SCARE_COSTS[tier]} tok)`);
  return true;
}

const spawnPointOut = { x: 0, z: 0 };

function isHauntingCandidateValid(
  engine: DreadDirectorEngine,
  px: number,
  pz: number,
  sx: number,
  sz: number
): boolean {
  if (engine.hasPreviousChunk) {
    const chunk = getChunkCoords(sx, 0, sz);
    if (chunk.cx === engine.previousChunkX && chunk.cz === engine.previousChunkZ) {
      return false;
    }
  }
  if (isWorldBlocked(sx, sz, PLAYER_STAND_HEIGHT, 0)) {
    return false;
  }
  if (!hasLineOfSightXZ(px, pz, sx, sz, 1.6)) {
    return false;
  }
  return true;
}

function findHauntingSpawnPosition(
  engine: DreadDirectorEngine,
  px: number,
  pz: number,
  playerYaw: number
): boolean {
  const startSide = nextDirectorRandom(engine) >= 0.5 ? 1 : -1;

  for (let i = 0; i < 8; i++) {
    const side = i % 2 === 0 ? startSide : -startSide;
    const angleMag =
      HAUNTING_MIN_ANGLE_RAD +
      nextDirectorRandom(engine) * (HAUNTING_MAX_ANGLE_RAD - HAUNTING_MIN_ANGLE_RAD);
    const angle = playerYaw + side * angleMag;
    const dist =
      HAUNTING_MIN_DIST_M + nextDirectorRandom(engine) * (HAUNTING_MAX_DIST_M - HAUNTING_MIN_DIST_M);
    const sx = px + Math.sin(angle) * dist;
    const sz = pz + Math.cos(angle) * dist;
    if (isHauntingCandidateValid(engine, px, pz, sx, sz)) {
      spawnPointOut.x = sx;
      spawnPointOut.z = sz;
      return true;
    }
  }

  const behindMin = (105 * Math.PI) / 180;
  const behindMax = (170 * Math.PI) / 180;
  for (let i = 0; i < 6; i++) {
    const side = i % 2 === 0 ? startSide : -startSide;
    const angleMag = behindMin + nextDirectorRandom(engine) * (behindMax - behindMin);
    const angle = playerYaw + side * angleMag;
    const dist =
      HAUNTING_MIN_DIST_M + nextDirectorRandom(engine) * (HAUNTING_MAX_DIST_M - HAUNTING_MIN_DIST_M);
    const sx = px + Math.sin(angle) * dist;
    const sz = pz + Math.cos(angle) * dist;
    if (isHauntingCandidateValid(engine, px, pz, sx, sz)) {
      spawnPointOut.x = sx;
      spawnPointOut.z = sz;
      return true;
    }
  }

  return false;
}

function pickHauntingKind(engine: DreadDirectorEngine, tier: HauntingTier): HauntingKind {
  const roll = nextDirectorRandom(engine);
  if (tier === 1) {
    if (engine.lastHauntingKind === 'eyes') return roll < 0.65 ? 'shadow' : 'eyes';
    if (engine.lastHauntingKind === 'shadow') return roll < 0.9 ? 'eyes' : 'shadow';
    return roll < 0.8 ? 'eyes' : 'shadow';
  }
  if (engine.lastHauntingKind === 'shadow') return roll < 0.65 ? 'eyes' : 'shadow';
  if (engine.lastHauntingKind === 'eyes') return roll < 0.9 ? 'shadow' : 'eyes';
  return roll < 0.8 ? 'shadow' : 'eyes';
}

function trySpawnHaunting(
  engine: DreadDirectorEngine,
  px: number,
  pz: number,
  playerYaw: number
): boolean {
  let targetTier: HauntingTier | null = null;
  if (canTriggerScare(engine, 'tier2')) {
    targetTier = 2;
  } else if (canTriggerScare(engine, 'tier1')) {
    if (engine.state === 'Unease' || engine.tokens >= 4 || engine.cooldowns.tier2 > 25) {
      targetTier = 1;
    }
  }

  if (targetTier === null) return false;
  if (!findHauntingSpawnPosition(engine, px, pz, playerYaw)) return false;

  const scareTier: ScareTier = targetTier === 1 ? 'tier1' : 'tier2';
  const kind = pickHauntingKind(engine, targetTier);
  const seed = Math.floor(nextDirectorRandom(engine) * 0xffffffff) >>> 0;
  const ok = consumeScareBudget(
    engine,
    scareTier,
    `T${targetTier} ${kind} (-${SCARE_COSTS[scareTier]} tok)`
  );
  if (!ok) return false;

  engine.hauntingSeq += 1;
  engine.lastHauntingKind = kind;
  engine.activeHaunting = {
    id: `haunt_${engine.hauntingSeq}_${seed}`,
    tier: targetTier,
    kind,
    x: spawnPointOut.x,
    y: kind === 'eyes' ? 2.05 : 0,
    z: spawnPointOut.z,
    spawnedAt: engine.sessionTimeSec,
    lookedAt: false,
    seed,
  };
  return true;
}

export function markHauntingLookedAt(engine: DreadDirectorEngine): boolean {
  if (!engine.activeHaunting || engine.activeHaunting.lookedAt) return false;
  engine.activeHaunting = {
    ...engine.activeHaunting,
    lookedAt: true,
  };
  return true;
}

export function dismissActiveHaunting(
  engine: DreadDirectorEngine,
  _reason: HauntingDismissReason
): boolean {
  if (!engine.activeHaunting) return false;
  engine.activeHaunting = null;
  return true;
}

function minSqToPoint(px: number, pz: number, lx: number, lz: number, curMinSq: number): number {
  const dx = px - lx;
  const dz = pz - lz;
  const dSq = dx * dx + dz * dz;
  return dSq < curMinSq ? dSq : curMinSq;
}

/**
 * Samples current room lit count and nearest lit world light distance across 3x3 nearby chunks.
 * Zero allocations; writes results directly into `out`.
 */
export function sampleRoomLightingStatus(
  playerX: number,
  playerZ: number,
  cx: number,
  cz: number,
  extinguishedLights: Record<string, boolean>,
  out: RoomLightingStatus
): RoomLightingStatus {
  const current = getChunkLayout(cx, cz);
  const total = current.roomLightIds.length;
  let litCount = 0;
  for (let i = 0; i < total; i++) {
    if (!extinguishedLights[current.roomLightIds[i]]) {
      litCount += 1;
    }
  }
  out.roomTotalLights = total;
  out.roomHasLights = total > 0;
  out.roomLitCount = litCount;

  const halfChunk = CHUNK_SIZE / 2;
  let minDistSq = Infinity;

  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      const layout = dx === 0 && dz === 0 ? current : getChunkLayout(cx + dx, cz + dz);
      const key = `${layout.cx}_${layout.cz}`;

      if (layout.hasChandelier && !extinguishedLights[`${key}_chandelier`]) {
        minDistSq = minSqToPoint(playerX, playerZ, layout.worldX, layout.worldZ, minDistSq);
      }
      if (layout.hasNorthArch && !extinguishedLights[`${key}_sconce_n`]) {
        const sz = layout.worldZ - halfChunk;
        minDistSq = minSqToPoint(playerX, playerZ, layout.worldX - 5.8, sz, minDistSq);
        minDistSq = minSqToPoint(playerX, playerZ, layout.worldX + 5.8, sz, minDistSq);
      }
      if (layout.hasWestArch && !extinguishedLights[`${key}_sconce_w`]) {
        const sx = layout.worldX - halfChunk;
        minDistSq = minSqToPoint(playerX, playerZ, sx, layout.worldZ - 5.8, minDistSq);
        minDistSq = minSqToPoint(playerX, playerZ, sx, layout.worldZ + 5.8, minDistSq);
      }
      for (let i = 0; i < layout.desks.length; i++) {
        const d = layout.desks[i];
        if (!extinguishedLights[`${d.id}_candles`]) {
          minDistSq = minSqToPoint(
            playerX,
            playerZ,
            layout.worldX + d.localX,
            layout.worldZ + d.localZ,
            minDistSq
          );
        }
      }
      for (let i = 0; i < layout.candelabras.length; i++) {
        const c = layout.candelabras[i];
        if (!extinguishedLights[c.id]) {
          minDistSq = minSqToPoint(
            playerX,
            playerZ,
            layout.worldX + c.x,
            layout.worldZ + c.z,
            minDistSq
          );
        }
      }
      for (let i = 0; i < layout.skulls.length; i++) {
        const sk = layout.skulls[i];
        if (sk.lightId && !extinguishedLights[sk.lightId]) {
          minDistSq = minSqToPoint(
            playerX,
            playerZ,
            layout.worldX + sk.x,
            layout.worldZ + sk.z,
            minDistSq
          );
        }
      }
    }
  }

  out.nearestLitLightDist = Number.isFinite(minDistSq) ? Math.sqrt(minDistSq) : Infinity;
  return out;
}

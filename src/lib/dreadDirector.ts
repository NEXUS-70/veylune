import {
  CHUNK_SIZE,
  PLAYER_STAND_HEIGHT,
  WALL_HEIGHT,
  floorToBaseY,
  getChunkCoords,
  getChunkLayout,
  getSurfaceAt,
  hasLineOfSightXZ,
  isWorldBlocked,
  type SurfaceKind,
} from './world';
import { getFloorProfile } from './floorProfile';
import {
  HELL_SET_PIECE_COOLDOWN_SEC,
  HELL_SET_PIECE_COST,
  HELL_SET_PIECE_DURATION_SEC,
  HELL_SET_PIECE_MIN_SESSION_SEC,
  canTriggerHellSetPiece,
  getHellSetPieceBeat,
} from './hellSetPiece';
import {
  STILL_READER_HANGING_MAX_DROP_M,
  STILL_READER_HANGING_MIN_DROP_M,
  STILL_READER_LOOK_DOT_THRESHOLD,
  STILL_READER_MIN_DIST_M,
  STILL_READER_STOP_MOTION_FPS,
  hasActiveArchivistWard,
  isPlayerLookingAtTarget,
  pickStillReaderVariant,
  shouldDismissStillReader,
  stepStillReaderApproach,
  wrapAngleRad,
  type ActiveStillReader,
  type StillReaderVariant,
} from './stillReaders';
import {
  resolveContact,
  type ActiveWard,
  type ContactResolutionOutcome,
  type ContactResolutionResult,
  type ContactScareKind,
  type WardId,
} from './wards';

export type DirectorState = 'Calm' | 'Unease' | 'Stalk' | 'Peak' | 'Relief';
export type ScareTier = 'tier1' | 'tier2' | 'tier3' | 'tier4' | 'hell';
export type HauntingKind = 'shadow' | 'eyes';
export type HauntingTier = 1 | 2;
export type Tier0EventKind = 'creak' | 'wind_sigh' | 'settle';
export type Tier1EventKind =
  | 'creak'
  | 'paper_rustle'
  | 'book_fall'
  | 'door_open'
  | 'footsteps_behind'
  | 'peripheral_glimpse';
export type Tier3EventKind = 'still_reader';
export type Tier4EventKind = 'tier4_contact' | 'tier4_ward_saved';
export type WatcherCueKind = 'watcher_blink';
export type HellCueKind = 'hell_tomas';
export type DirectorStateCueKind = 'tier2_fakeout' | 'peak_hush' | 'relief_warm';
export type DirectorCueKind =
  | 'tier0_creak'
  | 'tier0_wind_sigh'
  | 'tier0_settle'
  | 'tier1_creak'
  | 'tier1_paper_rustle'
  | 'tier1_book_fall'
  | 'tier1_door_open'
  | 'tier1_footsteps_behind'
  | 'tier1_peripheral_glimpse'
  | 'shadow_footstep'
  | 'watcher_blink'
  | 'tier3_still_reader'
  | 'tier4_contact'
  | 'tier4_ward_saved'
  | 'hell_tomas'
  | DirectorStateCueKind;
export type HauntingDismissReason =
  | 'looked_away'
  | 'direct_view'
  | 'too_close'
  | 'expired'
  | 'blocked';

export const ALL_TIER0_KINDS: readonly Tier0EventKind[] = ['creak', 'wind_sigh', 'settle'];
export const ALL_TIER1_KINDS: readonly Tier1EventKind[] = [
  'creak',
  'paper_rustle',
  'book_fall',
  'door_open',
  'footsteps_behind',
  'peripheral_glimpse',
];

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
export const FIRST_CONTACT_MIN_SESSION_SEC = 900;
export const CONTACT_TRIGGER_DIST_M = 1.8;
export const CONTACT_MIN_GAP_SEC = 360;
export const CONTACT_MAX_GAP_SEC = 480;
export const CONTACT_FAIL_DREAD_BUMP = 10;
export const CONTACT_FAIL_LOCK_SEC = 120;
export const CONTACT_PITY_START_SEC = 720;
export const CONTACT_PITY_RAMP_SEC = 600;
export const CONTACT_PITY_MAX_BONUS = 0.45;
export const CONTACT_PITY_MIN_DREAD = 50;
export const CONTACT_DEPTH_BONUS_PER_FLOOR = 0.015;
export const CONTACT_DEPTH_MAX_BONUS = 0.15;
export const CONTACT_MAX_CHANCE = 0.9;
export const TIER0_MIN_GAP_SEC = 16;
export const TIER0_MAX_GAP_SEC = 32;
export const TIER1_UNEASE_MIN_GAP_SEC = 25;
export const TIER1_UNEASE_MAX_GAP_SEC = 38;
export const FALLING_BOOK_MAX_COUNT = 4;
export const FALLING_BOOK_LIFETIME_SEC = 25;
export const FOLLOWING_STEPS_COUNT = 6;
export const FOLLOWING_STEPS_INTERVAL_SEC = 0.48;
export const FOLLOWING_STEPS_IDLE_TIMEOUT_SEC = 12;
export const TIER2_FAKEOUT_PROBABILITY = 0.2;
export const FAKEOUT_BREATHER_DREAD_RELIEF = 5;
export const PRE_PEAK_DREAD_THRESHOLD = 70;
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
  hell: HELL_SET_PIECE_COST,
};

export const SCARE_COOLDOWN_SEC: Record<ScareTier, number> = {
  tier1: 20,
  tier2: 90,
  tier3: 240,
  tier4: 420,
  hell: HELL_SET_PIECE_COOLDOWN_SEC,
};

export const HELL_MIN_SESSION_SEC = HELL_SET_PIECE_MIN_SESSION_SEC;
export const HELL_MIN_SESSION_SECONDS = HELL_MIN_SESSION_SEC;
export const HELL_COOLDOWN_SECONDS = SCARE_COOLDOWN_SEC.hell;
export const HELL_DURATION_SEC = HELL_SET_PIECE_DURATION_SEC;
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

export type ScareIntensity = 'off' | 'gentle' | 'full';

export interface DirectorKnobs {
  dreadGainMultiplier: number;
  cooldownMultiplier: number;
  contactChance: number;
  peakLengthSec: number;
  depthSlope: number;
  suppressScares?: boolean;
}

export const DEFAULT_DIRECTOR_KNOBS: DirectorKnobs = {
  dreadGainMultiplier: 1.0,
  cooldownMultiplier: 1.0,
  contactChance: 0.3,
  peakLengthSec: 12,
  depthSlope: 2,
  suppressScares: false,
};

export function getKnobsForScareIntensity(intensity: ScareIntensity): DirectorKnobs {
  switch (intensity) {
    case 'off':
      return {
        ...DEFAULT_DIRECTOR_KNOBS,
        dreadGainMultiplier: 0,
        contactChance: 0,
        suppressScares: true,
      };
    case 'gentle':
      return {
        ...DEFAULT_DIRECTOR_KNOBS,
        dreadGainMultiplier: 0.6,
        contactChance: 0,
        suppressScares: false,
      };
    case 'full':
    default:
      return { ...DEFAULT_DIRECTOR_KNOBS };
  }
}

export function setDirectorKnobs(
  engine: DreadDirectorEngine,
  patch: Partial<DirectorKnobs>
): void {
  Object.assign(engine.knobs, patch);
  if (engine.knobs.suppressScares) {
    engine.activeHaunting = null;
    engine.activeStillReader = null;
    engine.stillReaderDeferredTier3Cost = false;
    engine.peakHadBigEvent = false;
    engine.activeFollowingFootsteps = null;
    engine.hellActive = false;
    engine.hellElapsedSec = 0;
    engine.hellBeatIndex = -1;
    engine.prePeakHushActive = false;
    engine.ambienceDuckTarget = 1;
    engine.dread = clampDread(0, engine.lastSignals.minDread);
    if (engine.state !== 'Calm') {
      transitionState(engine, 'Calm', 'scares off');
    }
  }
}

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
  wards?: readonly ActiveWard[];
  archivistWardActive?: boolean;
  markedObjectDist?: number;
  markedObjectLineOfSight?: boolean;
  playerX?: number;
  playerZ?: number;
  playerYaw?: number;
  playerMoving?: boolean;
  readingOrMenu?: boolean;
  contactThreatDist?: number;
  movingTowardThreat?: boolean;
  contactThreatKind?: ContactScareKind;
  contactThreatId?: string;
  chunkX?: number;
  chunkZ?: number;
  canSpawnHaunting?: boolean;
  canTriggerHell?: boolean;
  openDrawers?: Record<string, boolean>;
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

export interface DirectorCue {
  id: number;
  tier: 0 | 1 | 2 | 3 | 4;
  kind: DirectorCueKind;
  eventKind:
    | Tier0EventKind
    | Tier1EventKind
    | DirectorStateCueKind
    | Tier3EventKind
    | Tier4EventKind
    | WatcherCueKind
    | HellCueKind;
  x: number;
  y: number;
  z: number;
  timeSec: number;
  drawerId?: string;
  drawerChunkX?: number;
  drawerChunkZ?: number;
  hauntingKind?: HauntingKind;
  variant?: StillReaderVariant;
  contactOutcome?: ContactResolutionOutcome;
  usedWardId?: WardId | null;
  comicEffect?: boolean;
  beatIndex?: number;
  beatSubtitle?: string;
}

export interface DreadDirectorStepResult {
  wardResolution: ContactResolutionResult | null;
}

export interface ActiveFallingBook {
  id: string;
  x: number;
  startY: number;
  endY: number;
  z: number;
  rotY: number;
  color: string;
  spawnedAt: number;
  expiresAt: number;
}

export interface ActiveFollowingFootsteps {
  id: string;
  startedAt: number;
  stepsRemaining: number;
  stepsTaken: number;
  stepTimerSec: number;
  stepIntervalSec: number;
  idleSec: number;
  distanceM: number;
  surface: SurfaceKind;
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
  activeStillReader: ActiveStillReader | null;
  lastHauntingKind: HauntingKind | null;
  hauntingSeq: number;
  hasCurrentChunk: boolean;
  currentChunkX: number;
  currentChunkZ: number;
  hasPreviousChunk: boolean;
  previousChunkX: number;
  previousChunkZ: number;
  timeInRoomSec: number;
  nextTier0AtSec: number;
  nextTier1AtSec: number;
  tier0LastUsedSeq: Record<Tier0EventKind, number>;
  tier1UseCount: Record<Tier1EventKind, number>;
  tier1LastUsedSeq: Record<Tier1EventKind, number>;
  tier0Seq: number;
  tier1Seq: number;
  cueSeq: number;
  pendingCues: DirectorCue[];
  activeFallingBooks: ActiveFallingBook[];
  activeFollowingFootsteps: ActiveFollowingFootsteps | null;
  lastEventSummary: string | null;
  lastPlayerX: number;
  lastPlayerZ: number;
  prePeakHushActive: boolean;
  ambienceDuckTarget: number;
  tier0Count: number;
  tier1Count: number;
  tier2Count: number;
  tier3Count: number;
  tier4Count: number;
  tier4WardSavedCount: number;
  tier4FakeoutCount: number;
  activePlayWithoutT4Sec: number;
  lastContactOutcome: ContactResolutionOutcome | null;
  lastContactCue: Tier4EventKind | null;
  lastContactResolution: ContactResolutionResult | null;
  stillReaderDeferredTier3Cost: boolean;
  peakHadBigEvent: boolean;
  fakeoutCount: number;
  reliefCueCount: number;
  currentFloor: number;
  hellActive: boolean;
  hellElapsedSec: number;
  hellBeatIndex: number;
  hellCount: number;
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
  const engine: DreadDirectorEngine = {
    dread: 0,
    state: 'Calm',
    tokens: 10,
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
    activeStillReader: null,
    lastHauntingKind: null,
    hauntingSeq: 0,
    hasCurrentChunk: false,
    currentChunkX: 0,
    currentChunkZ: 0,
    hasPreviousChunk: false,
    previousChunkX: 0,
    previousChunkZ: 0,
    timeInRoomSec: 0,
    nextTier0AtSec: 10,
    nextTier1AtSec: 0,
    tier0LastUsedSeq: { creak: -3, wind_sigh: -2, settle: -1 },
    tier1UseCount: {
      creak: 0,
      paper_rustle: 0,
      book_fall: 0,
      door_open: 0,
      footsteps_behind: 0,
      peripheral_glimpse: 0,
    },
    tier1LastUsedSeq: {
      creak: -6,
      paper_rustle: -5,
      book_fall: -4,
      door_open: -3,
      footsteps_behind: -2,
      peripheral_glimpse: -1,
    },
    tier0Seq: 0,
    tier1Seq: 0,
    cueSeq: 0,
    pendingCues: [],
    activeFallingBooks: [],
    activeFollowingFootsteps: null,
    lastEventSummary: null,
    lastPlayerX: 0,
    lastPlayerZ: 4,
    prePeakHushActive: false,
    ambienceDuckTarget: 1,
    tier0Count: 0,
    tier1Count: 0,
    tier2Count: 0,
    tier3Count: 0,
    tier4Count: 0,
    tier4WardSavedCount: 0,
    tier4FakeoutCount: 0,
    activePlayWithoutT4Sec: 0,
    lastContactOutcome: null,
    lastContactCue: null,
    lastContactResolution: null,
    stillReaderDeferredTier3Cost: false,
    peakHadBigEvent: false,
    fakeoutCount: 0,
    reliefCueCount: 0,
    currentFloor: 0,
    hellActive: false,
    hellElapsedSec: 0,
    hellBeatIndex: -1,
    hellCount: 0,
  };
  engine.nextTier0AtSec = 8 + nextDirectorRandom(engine) * 8;
  return engine;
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

function updateAmbienceDuckState(engine: DreadDirectorEngine): void {
  if (engine.state === 'Peak') {
    engine.prePeakHushActive = false;
    engine.ambienceDuckTarget = 0;
    return;
  }
  if (engine.state === 'Calm' || engine.state === 'Relief') {
    engine.prePeakHushActive = false;
    engine.ambienceDuckTarget = 1;
    return;
  }
  // Unease or Stalk: pre-Peak hush begins once dread crosses PRE_PEAK_DREAD_THRESHOLD (70).
  if (engine.dread >= PRE_PEAK_DREAD_THRESHOLD) {
    engine.prePeakHushActive = true;
    const progress = Math.max(
      0,
      Math.min(1, (engine.dread - PRE_PEAK_DREAD_THRESHOLD) / (75 - PRE_PEAK_DREAD_THRESHOLD))
    );
    engine.ambienceDuckTarget = Math.max(0, Math.round((1 - progress) * 0.35 * 100) / 100);
  } else {
    engine.prePeakHushActive = false;
    engine.ambienceDuckTarget = 1;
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
    engine.peakHadBigEvent = false;
    engine.timeSinceLastEventSec = 0;
    engine.prePeakHushActive = false;
    engine.ambienceDuckTarget = 0;
    engine.lastEventSummary = 'Peak (hush)';
    emitCue(engine, 2, 'peak_hush', 'peak_hush', engine.lastPlayerX, 1.4, engine.lastPlayerZ);
  }
  if (prev === 'Peak' && nextState === 'Relief') {
    engine.cooldowns.postPeakContact = Math.max(
      engine.cooldowns.postPeakContact,
      POST_PEAK_CONTACT_LOCK_SEC * engine.knobs.cooldownMultiplier
    );
  }
  if (prev === 'Peak' && nextState !== 'Peak') {
    engine.peakHadBigEvent = false;
  }
  if (nextState === 'Relief') {
    engine.prePeakHushActive = false;
    engine.ambienceDuckTarget = 1;
    engine.reliefCueCount += 1;
    engine.lastEventSummary = 'Relief (tone returns)';
    emitCue(engine, 0, 'relief_warm', 'relief_warm', engine.lastPlayerX, 1.4, engine.lastPlayerZ);
  } else if (nextState === 'Calm') {
    engine.prePeakHushActive = false;
    engine.ambienceDuckTarget = 1;
  }
  if (nextState === 'Calm' || nextState === 'Relief') {
    if (engine.stillReaderDeferredTier3Cost) {
      engine.tokens = Math.max(0, engine.tokens - SCARE_COSTS.tier3);
      engine.stillReaderDeferredTier3Cost = false;
    }
    engine.activeHaunting = null;
    engine.activeStillReader = null;
    engine.activeFollowingFootsteps = null;
    engine.hellActive = false;
    engine.hellElapsedSec = 0;
    engine.hellBeatIndex = -1;
  } else if (nextState === 'Peak') {
    engine.activeFollowingFootsteps = null;
  } else if (prev === 'Peak') {
    engine.hellActive = false;
    engine.hellElapsedSec = 0;
    engine.hellBeatIndex = -1;
  }
  pushEvent(engine, eventType, `${prev} -> ${nextState} (${reason})`);
}

function countActiveWarmWards(wards: readonly ActiveWard[]): number {
  let count = 0;
  for (let i = 0; i < wards.length; i++) {
    const w = wards[i];
    if (!w.dormant && w.warmthSec > 0 && w.charges > 0) {
      count += 1;
    }
  }
  return count;
}

/**
 * Computes current Tier 4 contact probability (base + pity after 12-15m when dread >= 50 + depth bonus).
 */
export function computeTier4ContactChance(
  engine: DreadDirectorEngine,
  floor = 0
): number {
  const base = engine.knobs.contactChance;
  if (engine.knobs.suppressScares || base <= 0) return 0;
  let pityBonus = 0;
  if (
    engine.activePlayWithoutT4Sec > CONTACT_PITY_START_SEC &&
    engine.dread >= CONTACT_PITY_MIN_DREAD
  ) {
    const progress = Math.min(
      1,
      (engine.activePlayWithoutT4Sec - CONTACT_PITY_START_SEC) / CONTACT_PITY_RAMP_SEC
    );
    pityBonus = progress * CONTACT_PITY_MAX_BONUS;
  }
  const depth = Math.max(0, -Math.trunc(floor));
  const depthBonus = Math.min(
    CONTACT_DEPTH_MAX_BONUS,
    depth * CONTACT_DEPTH_BONUS_PER_FLOOR
  );
  return Math.min(CONTACT_MAX_CHANCE, base + pityBonus + depthBonus);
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
  const activeWardCount =
    input.wards !== undefined ? countActiveWarmWards(input.wards) : (input.activeWards ?? 0);
  const wardReduction = Math.min(3, Math.max(0, activeWardCount));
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

function settleDeferredStillReaderCost(engine: DreadDirectorEngine): void {
  if (!engine.stillReaderDeferredTier3Cost) return;
  engine.tokens = Math.max(0, engine.tokens - SCARE_COSTS.tier3);
  engine.stillReaderDeferredTier3Cost = false;
}

function findContactThreat(
  engine: DreadDirectorEngine,
  input: DreadSignalsInput,
  px: number,
  pz: number,
  prevPlayerX: number,
  prevPlayerZ: number,
  playerYaw: number,
  moving: boolean
): {
  scareId: string;
  kind: ContactScareKind;
  x: number;
  z: number;
  clearActive: boolean;
} | null {
  const fx = Math.sin(playerYaw);
  const fz = Math.cos(playerYaw);

  const isApproachingTarget = (tx: number, tz: number): boolean => {
    const dx = tx - px;
    const dz = tz - pz;
    const dist = Math.hypot(dx, dz);
    if (dist > CONTACT_TRIGGER_DIST_M) return false;
    if (input.movingTowardThreat === true) return true;
    if (!moving) return false;
    const prevDist = Math.hypot(tx - prevPlayerX, tz - prevPlayerZ);
    if (prevDist - dist > 0.002) return true;
    const forwardDot = dist > 1e-4 ? (fx * dx + fz * dz) / dist : 1;
    return forwardDot >= 0.35;
  };

  if (engine.activeStillReader !== null) {
    const r = engine.activeStillReader;
    if (isApproachingTarget(r.x, r.z)) {
      return {
        scareId: r.id,
        kind: r.variant === 'hanging' ? 'hanger' : 'still_reader',
        x: r.x,
        z: r.z,
        clearActive: true,
      };
    }
  }

  if (engine.activeHaunting !== null) {
    const h = engine.activeHaunting;
    if (isApproachingTarget(h.x, h.z)) {
      return {
        scareId: h.id,
        kind: h.kind === 'eyes' ? 'watcher' : 'dark_contact',
        x: h.x,
        z: h.z,
        clearActive: true,
      };
    }
  }

  if (
    input.contactThreatDist !== undefined &&
    input.contactThreatDist <= CONTACT_TRIGGER_DIST_M &&
    Boolean(input.movingTowardThreat)
  ) {
    return {
      scareId: input.contactThreatId ?? `tier4_trap_${Math.round(engine.sessionTimeSec * 10)}`,
      kind: input.contactThreatKind ?? 'tier4_contact',
      x: px + fx * Math.max(0.5, input.contactThreatDist),
      z: pz + fz * Math.max(0.5, input.contactThreatDist),
      clearActive: false,
    };
  }

  return null;
}

function tryResolveTier4Contact(
  engine: DreadDirectorEngine,
  input: DreadSignalsInput,
  px: number,
  pz: number,
  prevPlayerX: number,
  prevPlayerZ: number,
  playerYaw: number,
  floor: number,
  moving: boolean,
  allowActiveEvents: boolean,
  minDread: number
): ContactResolutionResult | null {
  if (!allowActiveEvents || input.readingOrMenu || engine.peakHadBigEvent) return null;
  if (!canTriggerScare(engine, 'tier4')) return null;

  const threat = findContactThreat(
    engine,
    input,
    px,
    pz,
    prevPlayerX,
    prevPlayerZ,
    playerYaw,
    moving
  );
  if (!threat) return null;

  const chance = computeTier4ContactChance(engine, floor);
  const roll = nextDirectorRandom(engine);

  if (roll >= chance) {
    engine.stillReaderDeferredTier3Cost = false;
    if (threat.clearActive) {
      engine.activeStillReader = null;
      engine.activeHaunting = null;
    }
    engine.tier4FakeoutCount += 1;
    engine.fakeoutCount += 1;
    engine.dread = clampDread(
      engine.dread + CONTACT_FAIL_DREAD_BUMP * engine.knobs.dreadGainMultiplier,
      minDread
    );
    updateAmbienceDuckState(engine);
    engine.cooldowns.tier4 = Math.max(
      engine.cooldowns.tier4,
      CONTACT_FAIL_LOCK_SEC * engine.knobs.cooldownMultiplier
    );
    engine.timeSinceLastEventSec = 0;
    engine.lastEventSummary = 'T4 fake-out (+10 dread, 2m lock)';
    pushEvent(engine, 'scare', 'T4 fake-out (dread +10, contact blocked 120s)');
    emitCue(engine, 2, 'tier2_fakeout', 'tier2_fakeout', threat.x, 1.4, threat.z);
    return null;
  }

  engine.tokens = Math.max(0, engine.tokens - SCARE_COSTS.tier4);
  engine.cooldowns.tier4 =
    (CONTACT_MIN_GAP_SEC +
      nextDirectorRandom(engine) * (CONTACT_MAX_GAP_SEC - CONTACT_MIN_GAP_SEC)) *
    engine.knobs.cooldownMultiplier;
  engine.activePlayWithoutT4Sec = 0;
  engine.stillReaderDeferredTier3Cost = false;
  if (threat.clearActive) {
    engine.activeStillReader = null;
    engine.activeHaunting = null;
  }

  const resolution = resolveContact(input.wards ?? [], {
    scareId: threat.scareId,
    kind: threat.kind,
    floor,
    candleLit: input.candleLit,
  });
  engine.lastContactResolution = resolution;
  engine.tier4Count += 1;
  engine.lastContactOutcome = resolution.outcome;
  engine.timeSinceLastEventSec = 0;

  if (resolution.outcome !== 'full') {
    engine.tier4WardSavedCount += 1;
    engine.lastContactCue = 'tier4_ward_saved';
    transitionState(engine, 'Relief', 'ward softened contact');
    engine.cooldowns.postPeakContact = Math.max(
      engine.cooldowns.postPeakContact,
      POST_PEAK_CONTACT_LOCK_SEC * engine.knobs.cooldownMultiplier
    );
    engine.lastEventSummary = resolution.comicEffect
      ? 'T4 ward saved (comic)'
      : resolution.crackedWard
        ? 'T4 ward saved (cracked)'
        : 'T4 ward saved';
    pushEvent(
      engine,
      'scare',
      `T4 ward saved (${resolution.usedWardId ?? 'ward'}, ${resolution.outcome})`
    );
    emitCue(engine, 4, 'tier4_ward_saved', 'tier4_ward_saved', threat.x, 1.4, threat.z, {
      contactOutcome: resolution.outcome,
      usedWardId: resolution.usedWardId,
      comicEffect: resolution.comicEffect,
    });
    updateAmbienceDuckState(engine);
    return resolution;
  }

  engine.lastContactCue = 'tier4_contact';
  engine.dread = clampDread(Math.max(engine.dread, 80), minDread);
  if (engine.state !== 'Peak') {
    transitionState(engine, 'Peak', 'tier4 contact');
    engine.peakTargetSec = STATE_MIN_DURATION_SEC.PeakMin;
  } else {
    engine.peakTargetSec = Math.min(
      engine.peakTargetSec,
      engine.stateTimeSec + STATE_MIN_DURATION_SEC.PeakMin
    );
  }
  engine.peakHadBigEvent = true;
  engine.lastEventSummary = 'T4 contact';
  pushEvent(engine, 'scare', `T4 contact (${threat.kind}) (-${SCARE_COSTS.tier4} tok)`);
  emitCue(engine, 4, 'tier4_contact', 'tier4_contact', threat.x, 1.4, threat.z, {
    contactOutcome: 'full',
    usedWardId: null,
    comicEffect: false,
  });
  updateAmbienceDuckState(engine);
  return resolution;
}

/**
 * Advances the Dread Director by `dt` seconds (typically 0.1 s at 10 Hz).
 */
export function stepDreadDirector(
  engine: DreadDirectorEngine,
  input: DreadSignalsInput,
  dt: number
): DreadDirectorStepResult {
  if (!Number.isFinite(dt) || dt <= 0) {
    return { wardResolution: null };
  }

  engine.pendingCues.length = 0;
  engine.lastContactResolution = null;
  engine.sessionTimeSec += dt;
  engine.stateTimeSec += dt;
  engine.timeSinceLastEventSec += dt;
  const floor = Math.trunc(input.floor ?? engine.currentFloor);
  engine.currentFloor = floor;
  if (engine.hellActive) {
    engine.hellElapsedSec += dt;
    const beat = getHellSetPieceBeat(engine.hellElapsedSec);
    if (
      beat.index > engine.hellBeatIndex &&
      engine.hellElapsedSec + TIME_EPSILON < HELL_DURATION_SEC
    ) {
      engine.hellBeatIndex = beat.index;
      emitCue(
        engine,
        4,
        'hell_tomas',
        'hell_tomas',
        engine.lastPlayerX,
        floorToBaseY(floor) + 1.4,
        engine.lastPlayerZ,
        { beatIndex: beat.index, beatSubtitle: beat.subtitle }
      );
    }
  }
  if (
    !engine.knobs.suppressScares &&
    engine.knobs.contactChance > 0 &&
    !input.seated &&
    !input.readingOrMenu
  ) {
    engine.activePlayWithoutT4Sec += dt;
  }
  const prevPlayerX = engine.lastPlayerX;
  const prevPlayerZ = engine.lastPlayerZ;
  engine.lastPlayerX = input.playerX ?? engine.lastPlayerX;
  engine.lastPlayerZ = input.playerZ ?? engine.lastPlayerZ;

  // Expire transient falling books without allocating in the common case.
  if (engine.activeFallingBooks.length > 0) {
    let hasExpiredBook = false;
    for (let i = 0; i < engine.activeFallingBooks.length; i++) {
      if (engine.sessionTimeSec >= engine.activeFallingBooks[i].expiresAt) {
        hasExpiredBook = true;
        break;
      }
    }
    if (hasExpiredBook) {
      engine.activeFallingBooks = engine.activeFallingBooks.filter(
        (b) => engine.sessionTimeSec < b.expiresAt
      );
    }
  }

  // Decrement active cooldowns
  const cd = engine.cooldowns;
  if (cd.tier1 > 0) cd.tier1 = Math.max(0, cd.tier1 - dt);
  if (cd.tier2 > 0) cd.tier2 = Math.max(0, cd.tier2 - dt);
  if (cd.tier3 > 0) cd.tier3 = Math.max(0, cd.tier3 - dt);
  if (cd.tier4 > 0) cd.tier4 = Math.max(0, cd.tier4 - dt);
  if (!engine.hellActive && cd.hell > 0) {
    const nextHellCd = cd.hell - dt;
    cd.hell = nextHellCd <= TIME_EPSILON ? 0 : nextHellCd;
  }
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

  // Refill scare tokens in Unease (1 / 40s) and Stalk (1 / 25s); pause progress in Calm/Peak/Relief.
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
  } else if (engine.tokens >= DIRECTOR_MAX_TOKENS) {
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
      if (engine.hellActive) {
        if (engine.hellElapsedSec + TIME_EPSILON >= HELL_DURATION_SEC) {
          engine.hellActive = false;
          engine.hellElapsedSec = 0;
          engine.hellBeatIndex = -1;
          transitionState(engine, 'Relief', 'hell complete');
        }
      } else if (engine.stateTimeSec + TIME_EPSILON >= engine.peakTargetSec) {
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

  updateAmbienceDuckState(engine);

  // Track room residency for the 4 s entry grace & previous-room exclusion rules.
  const baseY = floorToBaseY(floor);
  const px = input.playerX ?? 0;
  const pz = input.playerZ ?? 0;
  const playerYaw = input.playerYaw ?? 0;
  const derivedChunk =
    input.chunkX !== undefined && input.chunkZ !== undefined
      ? null
      : getChunkCoords(px, baseY, pz);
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

  const scaresSuppressed = Boolean(engine.knobs.suppressScares);
  const allowHell =
    !scaresSuppressed && !input.seated && (input.canTriggerHell ?? input.canSpawnHaunting ?? true);
  const allowActiveEvents =
    !scaresSuppressed &&
    !engine.hellActive &&
    (input.canSpawnHaunting ?? true) &&
    !input.seated &&
    !input.readingOrMenu;
  const allowAmbient = !engine.hellActive && (input.canSpawnHaunting ?? true);
  const moving = Boolean(input.playerMoving) && allowActiveEvents;
  const archivistWardActive =
    input.wards !== undefined ? hasActiveArchivistWard(input.wards) : input.archivistWardActive;

  stepFollowingFootsteps(engine, px, pz, playerYaw, moving, dt);

  if (engine.activeHaunting !== null) {
    const expiredInEngine =
      engine.sessionTimeSec - engine.activeHaunting.spawnedAt > HAUNTING_MAX_LIFETIME_SEC + 0.5;
    if (
      !allowActiveEvents ||
      engine.state === 'Calm' ||
      engine.state === 'Relief' ||
      expiredInEngine
    ) {
      engine.activeHaunting = null;
    }
  }

  if (engine.activeStillReader !== null) {
    const reader = engine.activeStillReader;
    if (
      !allowActiveEvents ||
      engine.state === 'Calm' ||
      engine.state === 'Relief' ||
      reader.floor !== floor
    ) {
      settleDeferredStillReaderCost(engine);
      engine.activeStillReader = null;
    } else {
      const fx = Math.sin(playerYaw);
      const fz = Math.cos(playerYaw);
      const hasLos = hasLineOfSightXZ(px, pz, reader.x, reader.z, baseY + 1.6);
      const isSeen = isPlayerLookingAtTarget(
        px,
        pz,
        fx,
        fz,
        reader.x,
        reader.z,
        STILL_READER_LOOK_DOT_THRESHOLD,
        hasLos
      );
      const nextReader = stepStillReaderApproach(reader, {
        playerX: px,
        playerZ: pz,
        dt,
        isSeen,
        minStopDistM: STILL_READER_MIN_DIST_M,
        archivistWardActive,
        canMoveTo: (nx, nz) => !isWorldBlocked(nx, nz, PLAYER_STAND_HEIGHT, baseY),
      });
      if (shouldDismissStillReader(nextReader) !== null) {
        settleDeferredStillReaderCost(engine);
        engine.activeStillReader = null;
      } else {
        engine.activeStillReader = nextReader;
      }
    }
  }

  const wardResolution = tryResolveTier4Contact(
    engine,
    input,
    px,
    pz,
    prevPlayerX,
    prevPlayerZ,
    playerYaw,
    floor,
    moving,
    allowActiveEvents,
    sig.minDread
  );
  let scareFiredThisTick =
    wardResolution !== null || engine.lastContactCue !== null && engine.timeSinceLastEventSec === 0;

  if (engine.state === 'Peak' && !engine.hellActive && !engine.peakHadBigEvent && !scareFiredThisTick) {
    if (tryTriggerHellEvent(engine, 'Peak', allowHell, true, floor)) {
      scareFiredThisTick = true;
    }
  }

  const allowSpawnsNow = allowActiveEvents && !engine.hellActive && !engine.peakHadBigEvent;
  const savingForTier4 =
    engine.knobs.contactChance > 0 &&
    engine.sessionTimeSec + TIME_EPSILON >= FIRST_CONTACT_MIN_SESSION_SEC - 120 &&
    cd.tier4 <= 0 &&
    cd.postPeakContact <= 0 &&
    engine.tokens >= 2;

  if (allowSpawnsNow && !scareFiredThisTick) {
    const floorProfile = getFloorProfile(floor);
    const allowStillReaders =
      floor !== 0 &&
      (floorProfile.scareProfile.allowStillReaders || floorProfile.scareProfile.allowHangers);
    const armStillReaderForT4 = canTriggerScare(engine, 'tier4');
    if (
      allowStillReaders &&
      engine.activeStillReader === null &&
      engine.activeHaunting === null &&
      engine.timeInRoomSec + TIME_EPSILON >= HAUNTING_ROOM_GRACE_SEC &&
      canTriggerScare(engine, 'tier3') &&
      (armStillReaderForT4 || !savingForTier4)
    ) {
      scareFiredThisTick = trySpawnTier3StillReader(
        engine,
        px,
        pz,
        playerYaw,
        floor,
        armStillReaderForT4
      );
    }

    if (
      !scareFiredThisTick &&
      !savingForTier4 &&
      engine.activeHaunting === null &&
      engine.activeStillReader === null &&
      engine.timeInRoomSec + TIME_EPSILON >= HAUNTING_ROOM_GRACE_SEC &&
      canTriggerScare(engine, 'tier2')
    ) {
      scareFiredThisTick = trySpawnHauntingForTier(engine, 2, px, pz, playerYaw, floor);
    }

    const allowTier1UnderSave =
      !savingForTier4 ||
      engine.tokens >= SCARE_COSTS.tier4 + 1 ||
      (engine.state === 'Unease' &&
        engine.tokens >= 4 &&
        engine.sessionTimeSec < FIRST_CONTACT_MIN_SESSION_SEC);

    if (
      !scareFiredThisTick &&
      allowTier1UnderSave &&
      canTriggerScare(engine, 'tier1') &&
      engine.sessionTimeSec + TIME_EPSILON >= engine.nextTier1AtSec &&
      engine.timeInRoomSec + TIME_EPSILON >= 1.5 &&
      (engine.state === 'Unease' || engine.tokens >= 4 || engine.cooldowns.tier2 > 25)
    ) {
      scareFiredThisTick = tryTriggerTier1Event(
        engine,
        px,
        pz,
        playerYaw,
        cx,
        cz,
        floor,
        input.openDrawers
      );
    }
  }

  if (
    !scareFiredThisTick &&
    allowAmbient &&
    engine.state !== 'Peak' &&
    !engine.prePeakHushActive &&
    engine.sessionTimeSec + TIME_EPSILON >= engine.nextTier0AtSec &&
    engine.timeSinceLastEventSec >= 3.5
  ) {
    triggerTier0Event(engine, px, pz, playerYaw);
  }

  return { wardResolution };
}

/**
 * Applies a one-shot signal impulse (+4 hard landing, +15 rule broken, +8 eerie letter, -25 task done, set piece).
 */
export function applyDreadSignal(
  engine: DreadDirectorEngine,
  kind: DreadSignalEventKind,
  note?: string,
  dedupeKey?: string,
  options?: { allowHell?: boolean; floor?: number }
): boolean {
  if (options?.floor !== undefined) {
    engine.currentFloor = Math.trunc(options.floor);
  }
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
      break;
    }
    case 'eerie_letter': {
      engine.dread = clampDread(engine.dread + 8 * gainMult, minDread);
      pushEvent(engine, 'signal', note ?? 'Eerie letter (+8)');
      break;
    }
    case 'task_done': {
      engine.dread = clampDread(engine.dread - 25, minDread);
      pushEvent(engine, 'signal', note ?? 'Task done (-25)');
      break;
    }
    case 'rule_broken': {
      engine.dread = clampDread(engine.dread + 15 * gainMult, minDread);
      pushEvent(engine, 'signal', note ?? 'Rule broken (+15)');
      if (!engine.knobs.suppressScares) {
        if (engine.state !== 'Peak') {
          transitionState(engine, 'Peak', note ?? 'rule broken');
        }
        tryTriggerHellEvent(engine, note ?? 'rule broken', options?.allowHell ?? true, true, engine.currentFloor);
      }
      break;
    }
    case 'set_piece': {
      pushEvent(engine, 'signal', note ?? 'Set piece');
      if (!engine.knobs.suppressScares && engine.state !== 'Peak') {
        transitionState(engine, 'Peak', note ?? 'set piece');
      }
      break;
    }
  }
  updateAmbienceDuckState(engine);
  return true;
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
    engine.stillReaderDeferredTier3Cost = false;
    engine.peakHadBigEvent = false;
    engine.activeHaunting = null;
    engine.activeStillReader = null;
    engine.activeFollowingFootsteps = null;
    engine.hellActive = false;
    engine.hellElapsedSec = 0;
    engine.hellBeatIndex = -1;
  } else if (targetState === 'Peak') {
    engine.peakHadBigEvent = false;
    engine.activeFollowingFootsteps = null;
  } else {
    engine.peakHadBigEvent = false;
    engine.hellActive = false;
    engine.hellElapsedSec = 0;
    engine.hellBeatIndex = -1;
  }

  if (engine.state === targetState) {
    engine.stateTimeSec = 0;
    if (targetState === 'Peak') {
      engine.peakTargetSec = clampPeakLength(engine.knobs.peakLengthSec);
      engine.prePeakHushActive = false;
      engine.ambienceDuckTarget = 0;
      emitCue(engine, 2, 'peak_hush', 'peak_hush', engine.lastPlayerX, 1.4, engine.lastPlayerZ);
    } else if (targetState === 'Relief') {
      engine.prePeakHushActive = false;
      engine.ambienceDuckTarget = 1;
      engine.reliefCueCount += 1;
      emitCue(engine, 0, 'relief_warm', 'relief_warm', engine.lastPlayerX, 1.4, engine.lastPlayerZ);
    } else {
      updateAmbienceDuckState(engine);
    }
    pushEvent(engine, 'forced', `Forced ${targetState}`);
    return;
  }
  transitionState(engine, targetState, 'debug force', 'forced');
  updateAmbienceDuckState(engine);
}

export function canTriggerScare(engine: DreadDirectorEngine, tier: ScareTier): boolean {
  if (engine.knobs.suppressScares) return false;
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
        engine.sessionTimeSec + TIME_EPSILON >= FIRST_CONTACT_MIN_SESSION_SEC &&
        cd.tier4 <= 0 &&
        cd.postPeakContact <= 0 &&
        (engine.state === 'Stalk' || engine.state === 'Peak')
      );
    case 'hell':
      return (
        engine.state === 'Peak' &&
        canTriggerHellSetPiece(
          engine.currentFloor,
          engine.sessionTimeSec,
          engine.tokens,
          cd.hell,
          engine.knobs.suppressScares ? 'off' : 'full'
        )
      );
  }
}

export function canTriggerHellEvent(
  engine: DreadDirectorEngine,
  allowHell = true,
  requireTokens = true,
  floor = engine.currentFloor
): boolean {
  if (engine.knobs.suppressScares) return false;
  if (!allowHell || engine.hellActive) return false;
  if (engine.state !== 'Peak') return false;
  const effectiveTokens = requireTokens
    ? engine.tokens
    : Math.max(engine.tokens, HELL_SET_PIECE_COST);
  return canTriggerHellSetPiece(
    floor,
    engine.sessionTimeSec,
    effectiveTokens,
    engine.cooldowns.hell,
    engine.knobs.suppressScares ? 'off' : 'full'
  );
}

function tryTriggerHellEvent(
  engine: DreadDirectorEngine,
  reason: string,
  allowHell = true,
  requireTokens = true,
  floor = engine.currentFloor
): boolean {
  if (!canTriggerHellEvent(engine, allowHell, requireTokens, floor)) return false;

  engine.currentFloor = Math.trunc(floor);
  engine.hellActive = true;
  engine.hellElapsedSec = 0;
  engine.hellBeatIndex = 0;
  engine.hellCount += 1;
  engine.peakHadBigEvent = true;
  engine.stillReaderDeferredTier3Cost = false;
  engine.activeHaunting = null;
  engine.activeStillReader = null;
  engine.activeFollowingFootsteps = null;
  engine.tokens = Math.max(0, engine.tokens - SCARE_COSTS.hell);
  engine.cooldowns.hell = SCARE_COOLDOWN_SEC.hell * engine.knobs.cooldownMultiplier;
  engine.timeSinceLastEventSec = 0;
  engine.lastEventSummary = `Hell: Brother Tomas (${reason})`;
  pushEvent(engine, 'scare', `hell_tomas_set_piece (${reason})`);
  const firstBeat = getHellSetPieceBeat(0);
  emitCue(
    engine,
    4,
    'hell_tomas',
    'hell_tomas',
    engine.lastPlayerX,
    floorToBaseY(engine.currentFloor) + 1.4,
    engine.lastPlayerZ,
    { beatIndex: firstBeat.index, beatSubtitle: firstBeat.subtitle }
  );
  return true;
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
  sz: number,
  floor = 0
): boolean {
  const baseY = floorToBaseY(floor);
  if (engine.hasPreviousChunk) {
    const chunk = getChunkCoords(sx, baseY, sz);
    if (chunk.cx === engine.previousChunkX && chunk.cz === engine.previousChunkZ) {
      return false;
    }
  }
  if (isWorldBlocked(sx, sz, PLAYER_STAND_HEIGHT, baseY)) {
    return false;
  }
  if (!hasLineOfSightXZ(px, pz, sx, sz, baseY + 1.6)) {
    return false;
  }
  return true;
}

function findHauntingSpawnPosition(
  engine: DreadDirectorEngine,
  px: number,
  pz: number,
  playerYaw: number,
  floor = 0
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
    if (isHauntingCandidateValid(engine, px, pz, sx, sz, floor)) {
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
    if (isHauntingCandidateValid(engine, px, pz, sx, sz, floor)) {
      spawnPointOut.x = sx;
      spawnPointOut.z = sz;
      return true;
    }
  }

  return false;
}

function findStillReaderSpawnPosition(
  engine: DreadDirectorEngine,
  px: number,
  pz: number,
  playerYaw: number,
  floor = 0
): boolean {
  const startSide = nextDirectorRandom(engine) >= 0.5 ? 1 : -1;
  const behindMin = (105 * Math.PI) / 180;
  const behindMax = (170 * Math.PI) / 180;

  for (let i = 0; i < 10; i++) {
    const side = i % 2 === 0 ? startSide : -startSide;
    const angleMag = behindMin + nextDirectorRandom(engine) * (behindMax - behindMin);
    const angle = playerYaw + side * angleMag;
    const dist =
      HAUNTING_MIN_DIST_M + nextDirectorRandom(engine) * (HAUNTING_MAX_DIST_M - HAUNTING_MIN_DIST_M);
    const sx = px + Math.sin(angle) * dist;
    const sz = pz + Math.cos(angle) * dist;
    if (isHauntingCandidateValid(engine, px, pz, sx, sz, floor)) {
      spawnPointOut.x = sx;
      spawnPointOut.z = sz;
      return true;
    }
  }

  const flankMin = (65 * Math.PI) / 180;
  const flankMax = (105 * Math.PI) / 180;
  for (let i = 0; i < 6; i++) {
    const side = i % 2 === 0 ? startSide : -startSide;
    const angleMag = flankMin + nextDirectorRandom(engine) * (flankMax - flankMin);
    const angle = playerYaw + side * angleMag;
    const dist =
      HAUNTING_MIN_DIST_M + nextDirectorRandom(engine) * (HAUNTING_MAX_DIST_M - HAUNTING_MIN_DIST_M);
    const sx = px + Math.sin(angle) * dist;
    const sz = pz + Math.cos(angle) * dist;
    if (isHauntingCandidateValid(engine, px, pz, sx, sz, floor)) {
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

const FALLING_BOOK_COLORS = ['#4a1d1f', '#1d324a', '#2e4a2b', '#4a3a1d', '#3a1d4a'];
const tier1OrderScratch: Tier1EventKind[] = [...ALL_TIER1_KINDS];
const soundPointOut = { x: 0, z: 0 };
const drawerTargetOut = {
  found: false,
  drawerId: '',
  cx: 0,
  cz: 0,
  x: 0,
  z: 0,
};

function emitCue(
  engine: DreadDirectorEngine,
  tier: 0 | 1 | 2 | 3 | 4,
  kind: DirectorCueKind,
  eventKind:
    | Tier0EventKind
    | Tier1EventKind
    | DirectorStateCueKind
    | Tier3EventKind
    | Tier4EventKind
    | WatcherCueKind
    | HellCueKind,
  x: number,
  y: number,
  z: number,
  extra?: Partial<DirectorCue>
): void {
  engine.cueSeq += 1;
  engine.pendingCues.push({
    id: engine.cueSeq,
    tier,
    kind,
    eventKind,
    x,
    y,
    z,
    timeSec: Math.round(engine.sessionTimeSec * 10) / 10,
    ...extra,
  });
}

function findSoundPosition(
  engine: DreadDirectorEngine,
  px: number,
  pz: number,
  playerYaw: number,
  minDist: number,
  maxDist: number
): void {
  const startSide = nextDirectorRandom(engine) >= 0.5 ? 1 : -1;
  const minAngle = (55 * Math.PI) / 180;
  const maxAngle = (168 * Math.PI) / 180;

  for (let i = 0; i < 6; i++) {
    const side = i % 2 === 0 ? startSide : -startSide;
    const angleMag = minAngle + nextDirectorRandom(engine) * (maxAngle - minAngle);
    const angle = playerYaw + side * angleMag;
    const dist = minDist + nextDirectorRandom(engine) * (maxDist - minDist);
    const sx = px + Math.sin(angle) * dist;
    const sz = pz + Math.cos(angle) * dist;
    if (engine.hasPreviousChunk) {
      const chunk = getChunkCoords(sx, 0, sz);
      if (chunk.cx === engine.previousChunkX && chunk.cz === engine.previousChunkZ) {
        continue;
      }
    }
    soundPointOut.x = sx;
    soundPointOut.z = sz;
    return;
  }

  const fallbackAngle = playerYaw + Math.PI + startSide * 0.65;
  const fallbackDist = (minDist + maxDist) * 0.5;
  soundPointOut.x = px + Math.sin(fallbackAngle) * fallbackDist;
  soundPointOut.z = pz + Math.cos(fallbackAngle) * fallbackDist;
}

function trySpawnTier3StillReader(
  engine: DreadDirectorEngine,
  px: number,
  pz: number,
  playerYaw: number,
  floor = 0,
  deferTokenSpendForContact = false
): boolean {
  if (!findStillReaderSpawnPosition(engine, px, pz, playerYaw, floor)) return false;

  const floorProfile = getFloorProfile(floor);
  const variant = pickStillReaderVariant(floorProfile.scareProfile, nextDirectorRandom(engine));
  const seed = Math.floor(nextDirectorRandom(engine) * 0xffffffff) >>> 0;
  if (deferTokenSpendForContact) {
    if (!canTriggerScare(engine, 'tier3')) return false;
    engine.cooldowns.tier3 = SCARE_COOLDOWN_SEC.tier3 * engine.knobs.cooldownMultiplier;
    engine.timeSinceLastEventSec = 0;
    engine.stillReaderDeferredTier3Cost = true;
    pushEvent(engine, 'scare', `T3 still_reader (${variant}) (armed T4)`);
  } else {
    const ok = consumeScareBudget(
      engine,
      'tier3',
      `T3 still_reader (${variant}) (-${SCARE_COSTS.tier3} tok)`
    );
    if (!ok) return false;
    engine.stillReaderDeferredTier3Cost = false;
  }

  const baseY = floorToBaseY(floor);
  const ceilingY = baseY + WALL_HEIGHT;
  const fpsRoll = 9 + Math.floor(nextDirectorRandom(engine) * 3); // 9..11 fps (within 8-12 fps)
  const groupSize = variant === 'standing' ? 1 + Math.floor(nextDirectorRandom(engine) * 3) : 1;
  const dist = Math.hypot(px - spawnPointOut.x, pz - spawnPointOut.z);
  const toPlayerYaw = Math.atan2(px - spawnPointOut.x, pz - spawnPointOut.z);
  const bodyYaw =
    variant === 'seated'
      ? wrapAngleRad(toPlayerYaw + Math.PI + (nextDirectorRandom(engine) - 0.5) * 0.7)
      : variant === 'hanging'
        ? wrapAngleRad(toPlayerYaw + (nextDirectorRandom(engine) - 0.5) * 0.6)
        : toPlayerYaw;
  const hangDropM =
    variant === 'hanging'
      ? STILL_READER_HANGING_MIN_DROP_M +
        nextDirectorRandom(engine) *
          (STILL_READER_HANGING_MAX_DROP_M - STILL_READER_HANGING_MIN_DROP_M)
      : 0;
  const y = variant === 'hanging' ? ceilingY - hangDropM : baseY;

  engine.hauntingSeq += 1;
  engine.tier3Count += 1;
  engine.lastEventSummary = `T3 still_reader (${variant})`;
  engine.activeStillReader = {
    id: `still_${engine.hauntingSeq}_${seed}`,
    variant,
    floor,
    x: spawnPointOut.x,
    y,
    z: spawnPointOut.z,
    spawnedAt: engine.sessionTimeSec,
    ageSec: 0,
    poseIndex: seed % 6,
    poseAccumSec: 0,
    stopMotionFps: fpsRoll || STILL_READER_STOP_MOTION_FPS,
    frozen: false,
    seenSec: 0,
    seenCount: 0,
    stepsTaken: 0,
    distanceM: dist,
    seed,
    groupSize,
    bodyYaw,
    headYaw: 0,
    ceilingY,
    hangDropM,
    archivistCalmed: false,
    calmProgress: 0,
  };

  emitCue(
    engine,
    3,
    'tier3_still_reader',
    'still_reader',
    spawnPointOut.x,
    variant === 'hanging' ? y + 1.2 : variant === 'seated' ? y + 1.1 : y + 1.5,
    spawnPointOut.z,
    { variant }
  );
  return true;
}

function trySpawnHauntingForTier(
  engine: DreadDirectorEngine,
  targetTier: HauntingTier,
  px: number,
  pz: number,
  playerYaw: number,
  floor = 0
): boolean {
  if (!findHauntingSpawnPosition(engine, px, pz, playerYaw, floor)) return false;
  const baseY = floorToBaseY(floor);

  const scareTier: ScareTier = targetTier === 1 ? 'tier1' : 'tier2';
  if (targetTier === 2 && nextDirectorRandom(engine) < TIER2_FAKEOUT_PROBABILITY) {
    const ok = consumeScareBudget(
      engine,
      'tier2',
      `T2 fake-out (-${SCARE_COSTS.tier2} tok)`
    );
    if (!ok) return false;

    engine.activeHaunting = null;
    engine.fakeoutCount += 1;
    engine.dread = clampDread(
      engine.dread - FAKEOUT_BREATHER_DREAD_RELIEF,
      engine.lastSignals.minDread
    );
    updateAmbienceDuckState(engine);
    engine.nextTier0AtSec = Math.max(engine.nextTier0AtSec, engine.sessionTimeSec + 6);
    engine.nextTier1AtSec = Math.max(engine.nextTier1AtSec, engine.sessionTimeSec + 10);
    engine.lastEventSummary = 'T2 fake-out (breather)';
    emitCue(engine, 2, 'tier2_fakeout', 'tier2_fakeout', spawnPointOut.x, 1.4, spawnPointOut.z);
    return true;
  }

  const kind = pickHauntingKind(engine, targetTier);
  const seed = Math.floor(nextDirectorRandom(engine) * 0xffffffff) >>> 0;
  const note =
    targetTier === 1
      ? `T1 glimpse (${kind}) (-${SCARE_COSTS[scareTier]} tok)`
      : `T${targetTier} ${kind} (-${SCARE_COSTS[scareTier]} tok)`;
  const ok = consumeScareBudget(engine, scareTier, note);
  if (!ok) return false;

  engine.hauntingSeq += 1;
  engine.lastHauntingKind = kind;
  const y = baseY + (kind === 'eyes' ? 2.05 : 0);
  engine.activeHaunting = {
    id: `haunt_${engine.hauntingSeq}_${seed}`,
    tier: targetTier,
    kind,
    x: spawnPointOut.x,
    y,
    z: spawnPointOut.z,
    spawnedAt: engine.sessionTimeSec,
    lookedAt: false,
    seed,
  };

  if (targetTier === 2) {
    engine.tier2Count += 1;
    engine.lastEventSummary = `T2 ${kind}`;
  } else {
    emitCue(engine, 1, 'tier1_peripheral_glimpse', 'peripheral_glimpse', spawnPointOut.x, y + 1.2, spawnPointOut.z, {
      hauntingKind: kind,
    });
  }
  return true;
}

function findBookFallSpot(
  engine: DreadDirectorEngine,
  px: number,
  pz: number,
  playerYaw: number,
  cx: number,
  cz: number
): boolean {
  const layout = getChunkLayout(cx, cz);
  const shelves = layout.shelves;
  if (shelves.length > 0) {
    const fx = Math.sin(playerYaw);
    const fz = Math.cos(playerYaw);
    const startIdx = Math.floor(nextDirectorRandom(engine) * shelves.length);
    let bestX = 0;
    let bestZ = 0;
    let bestRot = 0;
    let bestScore = -Infinity;
    let found = false;

    for (let i = 0; i < shelves.length; i++) {
      const s = shelves[(startIdx + i) % shelves.length];
      const sx = layout.worldX + s.localX;
      const sz = layout.worldZ + s.localZ;
      const dx = sx - px;
      const dz = sz - pz;
      const dist = Math.hypot(dx, dz) || 1;
      const dot = (dx * fx + dz * fz) / dist;

      const nx = Math.cos(s.rotY);
      const nz = -Math.sin(s.rotY);
      for (const side of [1, -1]) {
        const bx = sx + nx * side * 0.62;
        const bz = sz + nz * side * 0.62;
        if (isWorldBlocked(bx, bz, 0.35, 0)) continue;
        // Prefer shelves off to the side or behind, and within reasonable hearing range.
        const score = (dot < 0.72 ? 2 : 0) - Math.abs(dist - 5.5) * 0.15;
        if (!found || score > bestScore) {
          found = true;
          bestScore = score;
          bestX = bx;
          bestZ = bz;
          bestRot = nextDirectorRandom(engine) * Math.PI * 2;
        }
      }
    }

    if (found) {
      soundPointOut.x = bestX;
      soundPointOut.z = bestZ;
      spawnPointOut.x = bestRot;
      return true;
    }
  }

  findSoundPosition(engine, px, pz, playerYaw, 3.8, 7.5);
  spawnPointOut.x = nextDirectorRandom(engine) * Math.PI * 2;
  return !isWorldBlocked(soundPointOut.x, soundPointOut.z, 0.35, 0);
}

function findDoorOpenTarget(
  engine: DreadDirectorEngine,
  px: number,
  pz: number,
  playerYaw: number,
  cx: number,
  cz: number,
  openDrawers?: Record<string, boolean>
): boolean {
  drawerTargetOut.found = false;
  drawerTargetOut.drawerId = '';

  const fx = Math.sin(playerYaw);
  const fz = Math.cos(playerYaw);
  let bestScore = -Infinity;

  for (let pass = 0; pass < 2; pass++) {
    for (let dxChunk = -1; dxChunk <= 1; dxChunk++) {
      for (let dzChunk = -1; dzChunk <= 1; dzChunk++) {
        if (pass === 0 && (dxChunk !== 0 || dzChunk !== 0)) continue;
        if (pass === 1 && dxChunk === 0 && dzChunk === 0) continue;

        const targetCx = cx + dxChunk;
        const targetCz = cz + dzChunk;
        if (
          engine.hasPreviousChunk &&
          targetCx === engine.previousChunkX &&
          targetCz === engine.previousChunkZ
        ) {
          continue;
        }

        const layout = getChunkLayout(targetCx, targetCz);
        for (let di = 0; di < layout.desks.length; di++) {
          const desk = layout.desks[di];
          const wx = layout.worldX + desk.localX;
          const wz = layout.worldZ + desk.localZ;
          const toX = wx - px;
          const toZ = wz - pz;
          const dist = Math.hypot(toX, toZ) || 1;
          const dot = (toX * fx + toZ * fz) / dist;

          const startSlot = Math.floor(nextDirectorRandom(engine) * 6);
          for (let s = 0; s < 6; s++) {
            const slot = (startSlot + s) % 6;
            const sideIdx = slot < 3 ? 0 : 1;
            const rowIdx = slot % 3;
            const drawerId = `${desk.id}_d_${sideIdx}_${rowIdx}`;
            if (openDrawers && openDrawers[drawerId]) continue;

            const score =
              (pass === 0 ? 4 : 0) +
              (dot < 0.7 ? 2.5 : 0) -
              Math.abs(dist - 6) * 0.2 +
              nextDirectorRandom(engine) * 0.25;
            if (!drawerTargetOut.found || score > bestScore) {
              bestScore = score;
              drawerTargetOut.found = true;
              drawerTargetOut.drawerId = drawerId;
              drawerTargetOut.cx = targetCx;
              drawerTargetOut.cz = targetCz;
              drawerTargetOut.x = wx;
              drawerTargetOut.z = wz;
            }
            break;
          }
        }
      }
    }
    if (drawerTargetOut.found) return true;
  }

  // Fallback if all nearby drawers are already open: latch/hinge rattle near current room desk or arch.
  findSoundPosition(engine, px, pz, playerYaw, 4.0, 8.5);
  drawerTargetOut.cx = cx;
  drawerTargetOut.cz = cz;
  drawerTargetOut.x = soundPointOut.x;
  drawerTargetOut.z = soundPointOut.z;
  return false;
}

function recordTier1Usage(engine: DreadDirectorEngine, kind: Tier1EventKind): void {
  engine.tier1Seq += 1;
  engine.tier1Count += 1;
  engine.tier1UseCount[kind] += 1;
  engine.tier1LastUsedSeq[kind] = engine.tier1Seq;
  engine.lastEventSummary = `T1 ${kind}`;

  const pacingGap =
    engine.state === 'Unease' || engine.state === 'Stalk'
      ? TIER1_UNEASE_MIN_GAP_SEC +
        nextDirectorRandom(engine) * (TIER1_UNEASE_MAX_GAP_SEC - TIER1_UNEASE_MIN_GAP_SEC)
      : SCARE_COOLDOWN_SEC.tier1;
  engine.nextTier1AtSec =
    engine.sessionTimeSec + pacingGap * engine.knobs.cooldownMultiplier;
  engine.nextTier0AtSec = Math.max(engine.nextTier0AtSec, engine.sessionTimeSec + 4);
}

function sortTier1CandidatesLru(engine: DreadDirectorEngine): void {
  // Simple insertion sort on a 6-element reusable array (zero allocations).
  for (let i = 1; i < tier1OrderScratch.length; i++) {
    const key = tier1OrderScratch[i];
    const keyCount = engine.tier1UseCount[key];
    const keySeq = engine.tier1LastUsedSeq[key];
    let j = i - 1;
    while (j >= 0) {
      const cur = tier1OrderScratch[j];
      const curCount = engine.tier1UseCount[cur];
      const curSeq = engine.tier1LastUsedSeq[cur];
      if (curCount < keyCount || (curCount === keyCount && curSeq <= keySeq)) {
        break;
      }
      tier1OrderScratch[j + 1] = cur;
      j -= 1;
    }
    tier1OrderScratch[j + 1] = key;
  }
}

function tryTriggerTier1Event(
  engine: DreadDirectorEngine,
  px: number,
  pz: number,
  playerYaw: number,
  cx: number,
  cz: number,
  floor = 0,
  openDrawers?: Record<string, boolean>
): boolean {
  sortTier1CandidatesLru(engine);

  for (let i = 0; i < tier1OrderScratch.length; i++) {
    const kind = tier1OrderScratch[i];

    switch (kind) {
      case 'peripheral_glimpse': {
        if (
          engine.activeHaunting !== null ||
          engine.activeStillReader !== null ||
          engine.timeInRoomSec + TIME_EPSILON < HAUNTING_ROOM_GRACE_SEC
        ) {
          continue;
        }
        if (trySpawnHauntingForTier(engine, 1, px, pz, playerYaw, floor)) {
          recordTier1Usage(engine, 'peripheral_glimpse');
          return true;
        }
        continue;
      }

      case 'footsteps_behind': {
        if (engine.activeFollowingFootsteps !== null) continue;
        if (
          !consumeScareBudget(
            engine,
            'tier1',
            `T1 footsteps_behind (-${SCARE_COSTS.tier1} tok)`
          )
        ) {
          return false;
        }
        const behindAngle = playerYaw + Math.PI + (nextDirectorRandom(engine) - 0.5) * 0.4;
        const bx = px + Math.sin(behindAngle) * 4.6;
        const bz = pz + Math.cos(behindAngle) * 4.6;
        engine.activeFollowingFootsteps = {
          id: `steps_${engine.tier1Seq + 1}`,
          startedAt: engine.sessionTimeSec,
          stepsRemaining: FOLLOWING_STEPS_COUNT,
          stepsTaken: 0,
          stepTimerSec: 0.34,
          stepIntervalSec: FOLLOWING_STEPS_INTERVAL_SEC,
          idleSec: 0,
          distanceM: 4.5,
          surface: getSurfaceAt(bx, bz),
        };
        recordTier1Usage(engine, 'footsteps_behind');
        emitCue(engine, 1, 'tier1_footsteps_behind', 'footsteps_behind', bx, 0.1, bz);
        return true;
      }

      case 'book_fall': {
        const validSpot = findBookFallSpot(engine, px, pz, playerYaw, cx, cz);
        if (!validSpot) continue;
        if (
          !consumeScareBudget(engine, 'tier1', `T1 book_fall (-${SCARE_COSTS.tier1} tok)`)
        ) {
          return false;
        }
        const colorIdx = Math.floor(nextDirectorRandom(engine) * FALLING_BOOK_COLORS.length);
        const startY = 1.45 + nextDirectorRandom(engine) * 0.55;
        const book: ActiveFallingBook = {
          id: `fallbook_${engine.tier1Seq + 1}_${Math.round(engine.sessionTimeSec * 10)}`,
          x: soundPointOut.x,
          startY,
          endY: 0.028,
          z: soundPointOut.z,
          rotY: spawnPointOut.x,
          color: FALLING_BOOK_COLORS[colorIdx % FALLING_BOOK_COLORS.length],
          spawnedAt: engine.sessionTimeSec,
          expiresAt: engine.sessionTimeSec + FALLING_BOOK_LIFETIME_SEC,
        };
        if (engine.activeFallingBooks.length >= FALLING_BOOK_MAX_COUNT) {
          engine.activeFallingBooks = [...engine.activeFallingBooks.slice(1), book];
        } else {
          engine.activeFallingBooks = [...engine.activeFallingBooks, book];
        }
        recordTier1Usage(engine, 'book_fall');
        emitCue(engine, 1, 'tier1_book_fall', 'book_fall', book.x, 0.18, book.z);
        return true;
      }

      case 'door_open': {
        const hasDrawer = findDoorOpenTarget(engine, px, pz, playerYaw, cx, cz, openDrawers);
        if (
          !consumeScareBudget(engine, 'tier1', `T1 door_open (-${SCARE_COSTS.tier1} tok)`)
        ) {
          return false;
        }
        recordTier1Usage(engine, 'door_open');
        emitCue(
          engine,
          1,
          'tier1_door_open',
          'door_open',
          drawerTargetOut.x,
          0.55,
          drawerTargetOut.z,
          hasDrawer
            ? {
                drawerId: drawerTargetOut.drawerId,
                drawerChunkX: drawerTargetOut.cx,
                drawerChunkZ: drawerTargetOut.cz,
              }
            : undefined
        );
        return true;
      }

      case 'paper_rustle': {
        findSoundPosition(engine, px, pz, playerYaw, 3.5, 8.0);
        if (
          !consumeScareBudget(
            engine,
            'tier1',
            `T1 paper_rustle (-${SCARE_COSTS.tier1} tok)`
          )
        ) {
          return false;
        }
        recordTier1Usage(engine, 'paper_rustle');
        emitCue(
          engine,
          1,
          'tier1_paper_rustle',
          'paper_rustle',
          soundPointOut.x,
          1.05,
          soundPointOut.z
        );
        return true;
      }

      case 'creak': {
        findSoundPosition(engine, px, pz, playerYaw, 4.5, 9.5);
        if (
          !consumeScareBudget(engine, 'tier1', `T1 creak (-${SCARE_COSTS.tier1} tok)`)
        ) {
          return false;
        }
        recordTier1Usage(engine, 'creak');
        emitCue(engine, 1, 'tier1_creak', 'creak', soundPointOut.x, 1.35, soundPointOut.z);
        return true;
      }
    }
  }

  return false;
}

function stepFollowingFootsteps(
  engine: DreadDirectorEngine,
  px: number,
  pz: number,
  playerYaw: number,
  moving: boolean,
  dt: number
): void {
  const active = engine.activeFollowingFootsteps;
  if (!active) return;

  if (engine.state === 'Calm' || engine.state === 'Relief' || engine.state === 'Peak') {
    engine.activeFollowingFootsteps = null;
    return;
  }

  if (!moving) {
    active.idleSec += dt;
    if (active.idleSec >= FOLLOWING_STEPS_IDLE_TIMEOUT_SEC) {
      engine.activeFollowingFootsteps = null;
    }
    return;
  }

  active.idleSec = 0;
  active.stepTimerSec += dt;
  if (active.stepTimerSec + TIME_EPSILON >= active.stepIntervalSec) {
    active.stepTimerSec = Math.max(0, active.stepTimerSec - active.stepIntervalSec);
    active.stepsTaken += 1;
    active.stepsRemaining -= 1;

    const sideSign = active.stepsTaken % 2 === 0 ? 1 : -1;
    const behindAngle = playerYaw + Math.PI + sideSign * 0.22;
    const stepDist = Math.max(2.5, active.distanceM - active.stepsTaken * 0.22);
    const bx = px + Math.sin(behindAngle) * stepDist;
    const bz = pz + Math.cos(behindAngle) * stepDist;
    active.surface = getSurfaceAt(bx, bz);

    emitCue(engine, 1, 'shadow_footstep', 'footsteps_behind', bx, 0.08, bz);

    if (active.stepsRemaining <= 0) {
      engine.activeFollowingFootsteps = null;
    }
  }
}

function triggerTier0Event(
  engine: DreadDirectorEngine,
  px: number,
  pz: number,
  playerYaw: number
): void {
  let chosen: Tier0EventKind = ALL_TIER0_KINDS[0];
  let oldestSeq = engine.tier0LastUsedSeq[chosen];
  for (let i = 1; i < ALL_TIER0_KINDS.length; i++) {
    const candidate = ALL_TIER0_KINDS[i];
    if (engine.tier0LastUsedSeq[candidate] < oldestSeq) {
      chosen = candidate;
      oldestSeq = engine.tier0LastUsedSeq[candidate];
    }
  }

  engine.tier0Seq += 1;
  engine.tier0Count += 1;
  engine.tier0LastUsedSeq[chosen] = engine.tier0Seq;
  engine.lastEventSummary = `T0 ${chosen}`;
  engine.nextTier0AtSec =
    engine.sessionTimeSec +
    TIER0_MIN_GAP_SEC +
    nextDirectorRandom(engine) * (TIER0_MAX_GAP_SEC - TIER0_MIN_GAP_SEC);

  findSoundPosition(engine, px, pz, playerYaw, 6.0, 13.0);
  const y = chosen === 'wind_sigh' ? 1.8 : chosen === 'creak' ? 1.2 : 0.65;
  const cueKind: DirectorCueKind =
    chosen === 'creak'
      ? 'tier0_creak'
      : chosen === 'wind_sigh'
        ? 'tier0_wind_sigh'
        : 'tier0_settle';
  emitCue(engine, 0, cueKind, chosen, soundPointOut.x, y, soundPointOut.z);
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

export function dismissActiveStillReader(engine: DreadDirectorEngine): boolean {
  if (!engine.activeStillReader) return false;
  settleDeferredStillReaderCost(engine);
  engine.activeStillReader = null;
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

export const WATCHER_EYE_COUNT = 10;
export const WATCHER_BLINK_DURATION_SEC = 0.16;
export const WATCHER_BLINK_MAX_AUDIBLE_DIST_M = 16;
export const WATCHER_BLINK_AUDIO_COOLDOWN_SEC = 0.85;

export interface WatcherBlinkState {
  leftScaleY: number;
  rightScaleY: number;
  leftBlinking: boolean;
  rightBlinking: boolean;
  anyBlinking: boolean;
}

export interface WatcherBlinkAudioEdgeResult {
  nextMask: number;
  shouldPlay: boolean;
  triggeredEyeIndex: number;
}

function hashWatcherChannel(seed: number, eyeIndex: number, channel: number): number {
  let h =
    ((seed >>> 0) ^
      Math.imul((eyeIndex | 0) + 31, 0x9e3779b1) ^
      Math.imul((channel | 0) + 11, 0x85ebca6b)) >>>
    0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function sampleSingleEyeBlinkScale(timeSec: number, period: number, phase: number): number {
  const localT = (((timeSec + phase) % period) + period) % period;
  if (localT >= WATCHER_BLINK_DURATION_SEC) return 1;
  const u = localT / WATCHER_BLINK_DURATION_SEC;
  return 1 - Math.sin(u * Math.PI) * 0.9;
}

/**
 * Computes asynchronous left/right eyelid scale and blink flags for a Watcher eye pair.
 * Each pair and left/right eye uses independent deterministic periods and phase offsets.
 */
export function computeWatcherBlinkState(
  timeSec: number,
  eyeIndex: number,
  seed: number
): WatcherBlinkState {
  const t = Number.isFinite(timeSec) ? Math.max(0, timeSec) : 0;
  const hPeriodL = hashWatcherChannel(seed, eyeIndex, 0);
  const hPeriodR = hashWatcherChannel(seed, eyeIndex, 1);
  const hPhaseL = hashWatcherChannel(seed, eyeIndex, 2);
  const hPhaseR = hashWatcherChannel(seed, eyeIndex, 3);

  const periodL = 1.85 + hPeriodL * 1.95;
  const periodR = periodL * (1.17 + hPeriodR * 0.25);
  const phaseL = hPhaseL * periodL;
  const phaseR = (phaseL + 0.38 + hPhaseR * Math.max(0.25, periodR - 0.65)) % periodR;

  const leftScaleY = sampleSingleEyeBlinkScale(t, periodL, phaseL);
  const rightScaleY = sampleSingleEyeBlinkScale(t, periodR, phaseR);
  const leftBlinking = leftScaleY < 0.72;
  const rightBlinking = rightScaleY < 0.72;

  return {
    leftScaleY,
    rightScaleY,
    leftBlinking,
    rightBlinking,
    anyBlinking: leftBlinking || rightBlinking,
  };
}

/**
 * Evaluates rising-edge Watcher blink sound triggers with distance and cooldown throttling.
 */
export function evaluateWatcherBlinkAudioEdge(
  prevMask: number,
  timeSec: number,
  distM: number,
  seed: number,
  lastAudioSec: number,
  eyeCount: number = WATCHER_EYE_COUNT,
  cooldownSec: number = WATCHER_BLINK_AUDIO_COOLDOWN_SEC
): WatcherBlinkAudioEdgeResult {
  const count = Math.max(1, Math.min(15, Math.trunc(eyeCount)));
  let nextMask = 0;
  let triggeredEyeIndex = -1;

  for (let i = 0; i < count; i++) {
    const blink = computeWatcherBlinkState(timeSec, i, seed);
    const pairBits = (blink.leftBlinking ? 1 : 0) | (blink.rightBlinking ? 2 : 0);
    if (pairBits !== 0) {
      const shifted = pairBits << (i * 2);
      nextMask |= shifted;
      if (triggeredEyeIndex < 0 && (shifted & ~prevMask) !== 0) {
        triggeredEyeIndex = i;
      }
    }
  }

  const nearby = Number.isFinite(distM) && distM <= WATCHER_BLINK_MAX_AUDIBLE_DIST_M;
  const cooled = timeSec - lastAudioSec >= cooldownSec;
  const shouldPlay = triggeredEyeIndex >= 0 && nearby && cooled;

  return {
    nextMask,
    shouldPlay,
    triggeredEyeIndex,
  };
}

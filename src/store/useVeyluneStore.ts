import { create } from 'zustand';
import {
  playDirectorCue,
  setAmbienceDuck,
  setAudioVolumes,
  setCandleDroneLit,
  setMonoAudio,
  setRoomToneForArchetype,
} from '../audio/audioEngine';
import {
  applyDreadSignal,
  computeDepthMinDread,
  createDreadDirector,
  dismissActiveHaunting,
  dismissActiveStillReader,
  forceDirectorState as forceDirectorEngineState,
  getKnobsForScareIntensity,
  markHauntingLookedAt as markDirectorHauntingLookedAt,
  setDirectorKnobs,
  stepDreadDirector,
  type ActiveFallingBook,
  type ActiveHaunting,
  type DirectorCooldowns,
  type DirectorCue,
  type DirectorCueKind,
  type DirectorEventLogEntry,
  type DirectorSignalSummary,
  type DirectorState,
  type DreadSignalEventKind,
  type DreadSignalsInput,
  type HauntingDismissReason,
  type ScareIntensity,
  type Tier4EventKind,
} from '../lib/dreadDirector';
import type { ActiveStillReader } from '../lib/stillReaders';
import {
  canSpawnInkThingFromBook,
  createActiveInkThing,
  stepActiveInkThing,
  type ActiveInkThing,
} from '../lib/floorCreatures';
import {
  TOMAS_HELL_LEDGER_LINE,
  TOMAS_HELL_LEDGER_THREAD,
  getHellSetPieceBeat,
} from '../lib/hellSetPiece';
import {
  DEFAULT_KEYBINDS,
  clampFov,
  clampSensitivity,
  loadExtendedUxPreferences,
  rebindKeyAction,
  saveExtendedUxPreferences,
  type ExtendedUxPreferences,
  type KeybindAction,
  type KeybindMap,
} from '../lib/uxAccess';
import {
  emitAnalyticsEvent,
  isAnalyticsEnabled,
  markAnalyticsSessionStart,
  setAnalyticsEnabled,
} from '../lib/analytics';
import type { HintStrength } from '../lib/ledger';
import type { QualityPreset } from '../lib/fireQuality';
import {
  FIRST_FORK_PLAQUE,
  createAddressedToYouLetter,
} from '../lib/firstFifteen';
import { composeDeterministicLetter } from '../lib/letterEngine';
import type { LetterThread } from '../lib/letterSchema';
import { FORBIDDEN_BOOK_KEY } from '../lib/lore';
import {
  createInitialTaskEngineState,
  needsTaskTick,
  processTaskEvent,
  type TaskEngineState,
  type TaskGameEvent,
  type TaskStepResult,
} from '../lib/tasks';
import {
  addGiftCandleWarmth,
  applyWardLossRule,
  grantWard,
  resolveContact,
  tickWardWarmth,
  warmWardsOnRelight,
  type ActiveWard,
  type ContactResolutionOutcome,
  type ContactResolutionResult,
  type ContactScareInput,
  type WardId,
  type WardLossTrigger,
} from '../lib/wards';
import { CHUNK_SIZE, WALL_HEIGHT, getChunkCoords, getChunkLayout } from '../lib/world';
import { isStandingLightOffByFloorRule } from '../lib/floorProfile';
import {
  GIFT_CANDLE_WARMTH_SEC,
  isTimeCapsuleExpired,
  loadSharedCommunitySnapshot,
  makeEchoChairObjectId,
  makeEchoStepObjectId,
  makeGiftCandleObjectId,
  parseCommunityWorldStates,
  publishSharedEcho,
  publishSharedGiftCandle,
  type GiftCandleRecord,
  type RoomEchoRecord,
} from '../lib/communitySync';
import {
  createProgressSnapshot,
  ensureAnonymousUserId,
  loadLocalProgress,
  loadRemoteProgress,
  mergeProgressSnapshots,
  saveLocalProgress,
  saveRemoteProgress,
} from '../lib/progressPersistence';
import {
  upsertWorldState,
  type BookRecord,
  type Letter,
  type WorldStateRecord,
} from '../lib/supabase';

const AUDIO_STORAGE_KEY = 'veylune.audio.v1';
const ACCESS_STORAGE_KEY = 'veylune.access.v1';

export interface SubtitleState {
  text: string;
  expiresAt: number;
}

interface PersistedAccessibilitySettings {
  scareIntensity: ScareIntensity;
  photosensitivityMode: boolean;
  reduceHeadBob: boolean;
  whisperSubtitles: boolean;
  hintStrength: HintStrength;
  qualityPreset: QualityPreset;
}

const DEFAULT_ACCESS_SETTINGS: PersistedAccessibilitySettings = {
  scareIntensity: 'full',
  photosensitivityMode: false,
  reduceHeadBob: false,
  whisperSubtitles: true,
  hintStrength: 'soft',
  qualityPreset: 'high',
};

function loadAccessibilitySettings(): PersistedAccessibilitySettings {
  if (typeof window === 'undefined') return DEFAULT_ACCESS_SETTINGS;
  try {
    const raw = window.localStorage.getItem(ACCESS_STORAGE_KEY);
    if (!raw) return DEFAULT_ACCESS_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<PersistedAccessibilitySettings>;
    const intensity: ScareIntensity =
      parsed.scareIntensity === 'off' ||
      parsed.scareIntensity === 'gentle' ||
      parsed.scareIntensity === 'full'
        ? parsed.scareIntensity
        : DEFAULT_ACCESS_SETTINGS.scareIntensity;
    const hintStrength: HintStrength =
      parsed.hintStrength === 'off' ||
      parsed.hintStrength === 'soft' ||
      parsed.hintStrength === 'strong'
        ? parsed.hintStrength
        : DEFAULT_ACCESS_SETTINGS.hintStrength;
    return {
      scareIntensity: intensity,
      photosensitivityMode:
        typeof parsed.photosensitivityMode === 'boolean'
          ? parsed.photosensitivityMode
          : DEFAULT_ACCESS_SETTINGS.photosensitivityMode,
      reduceHeadBob:
        typeof parsed.reduceHeadBob === 'boolean'
          ? parsed.reduceHeadBob
          : DEFAULT_ACCESS_SETTINGS.reduceHeadBob,
      whisperSubtitles:
        typeof parsed.whisperSubtitles === 'boolean'
          ? parsed.whisperSubtitles
          : DEFAULT_ACCESS_SETTINGS.whisperSubtitles,
      hintStrength,
      qualityPreset:
        parsed.qualityPreset === 'low' ||
        parsed.qualityPreset === 'medium' ||
        parsed.qualityPreset === 'high'
          ? parsed.qualityPreset
          : DEFAULT_ACCESS_SETTINGS.qualityPreset,
    };
  } catch {
    return DEFAULT_ACCESS_SETTINGS;
  }
}

function persistAccessibilitySettings(next: PersistedAccessibilitySettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ACCESS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota/private mode errors.
  }
}

const initialAccess = loadAccessibilitySettings();

interface PersistedAudioSettings {
  masterVolume: number;
  sfxVolume: number;
  ambienceVolume: number;
  audioMuted: boolean;
}

const DEFAULT_AUDIO_SETTINGS: PersistedAudioSettings = {
  masterVolume: 0.85,
  sfxVolume: 0.9,
  ambienceVolume: 0.75,
  audioMuted: false,
};

function clampVolume(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

function loadAudioSettings(): PersistedAudioSettings {
  if (typeof window === 'undefined') return DEFAULT_AUDIO_SETTINGS;
  try {
    const raw = window.localStorage.getItem(AUDIO_STORAGE_KEY);
    if (!raw) return DEFAULT_AUDIO_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<PersistedAudioSettings>;
    return {
      masterVolume:
        typeof parsed.masterVolume === 'number'
          ? clampVolume(parsed.masterVolume)
          : DEFAULT_AUDIO_SETTINGS.masterVolume,
      sfxVolume:
        typeof parsed.sfxVolume === 'number'
          ? clampVolume(parsed.sfxVolume)
          : DEFAULT_AUDIO_SETTINGS.sfxVolume,
      ambienceVolume:
        typeof parsed.ambienceVolume === 'number'
          ? clampVolume(parsed.ambienceVolume)
          : DEFAULT_AUDIO_SETTINGS.ambienceVolume,
      audioMuted:
        typeof parsed.audioMuted === 'boolean'
          ? parsed.audioMuted
          : DEFAULT_AUDIO_SETTINGS.audioMuted,
    };
  } catch {
    return DEFAULT_AUDIO_SETTINGS;
  }
}

function persistAudioSettings(next: PersistedAudioSettings): void {
  setAudioVolumes({
    masterVolume: next.masterVolume,
    sfxVolume: next.sfxVolume,
    ambienceVolume: next.ambienceVolume,
    muted: next.audioMuted,
  });
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(AUDIO_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota/private mode errors.
  }
}

function updateAudioFields(
  state: VeyluneState,
  patch: Partial<PersistedAudioSettings>
): PersistedAudioSettings {
  const next: PersistedAudioSettings = {
    masterVolume:
      patch.masterVolume !== undefined ? clampVolume(patch.masterVolume) : state.masterVolume,
    sfxVolume: patch.sfxVolume !== undefined ? clampVolume(patch.sfxVolume) : state.sfxVolume,
    ambienceVolume:
      patch.ambienceVolume !== undefined
        ? clampVolume(patch.ambienceVolume)
        : state.ambienceVolume,
    audioMuted: patch.audioMuted !== undefined ? patch.audioMuted : state.audioMuted,
  };
  persistAudioSettings(next);
  return next;
}

const initialAudio = loadAudioSettings();
setAudioVolumes({
  masterVolume: initialAudio.masterVolume,
  sfxVolume: initialAudio.sfxVolume,
  ambienceVolume: initialAudio.ambienceVolume,
  muted: initialAudio.audioMuted,
});
setCandleDroneLit(true);
const initialUx = loadExtendedUxPreferences();
setMonoAudio(initialUx.monoAudio);
const initialProgress = loadLocalProgress();

export interface PlacementDraft {
  mode: 'placed' | 'drifting' | 'reply';
  position?: [number, number, number];
  rotation?: [number, number, number];
  placementType?: 'surface' | 'floating';
  parentLetterId?: string;
  parentSignature?: string | null;
}

export interface SeatedState {
  chairId: string;
  seatPos: [number, number, number];
  lookAt: [number, number];
  returnPos: [number, number];
}

export interface HoveredBookSlot {
  bookKey: string;
  shelfId: string;
  cx: number;
  cz: number;
  side: number;
  row: number;
  col: number;
}

export interface HoveredInteractable {
  type: 'letter' | 'chair' | 'light' | 'drawer' | 'bookshelf' | 'plaque';
  id: string;
  label: string;
  data?: Record<string, unknown>;
}

export interface OpenBookState {
  bookKey: string;
  shelfId: string;
  cx: number;
  cz: number;
  side: number;
  row: number;
  col: number;
  title: string;
  author: string;
  content: string;
  isEdited: boolean;
}

export interface TeleportRequest {
  x: number;
  z: number;
  floor?: number;
  lookAt?: [number, number];
}

interface VeyluneState {
  letters: Letter[];
  secretLetters: Letter[];
  currentChunk: [number, number];
  currentFloor: number;
  playerCoords: [number, number];
  teleportRequest: TeleportRequest | null;

  candleLit: boolean;
  isCrouching: boolean;
  isSprinting: boolean;
  noise: number;
  hellActive: boolean;
  seatedChair: SeatedState | null;
  hoveredInteractable: HoveredInteractable | null;
  hoveredBookSlot: HoveredBookSlot | null;

  dread: number;
  directorState: DirectorState;
  directorTokens: number;
  directorCooldowns: DirectorCooldowns;
  directorSignals: DirectorSignalSummary;
  directorEvents: DirectorEventLogEntry[];
  directorSessionTimeSec: number;
  directorStateTimeSec: number;
  activeHaunting: ActiveHaunting | null;
  activeStillReader: ActiveStillReader | null;
  activeInkThing: ActiveInkThing | null;
  fallingBooks: ActiveFallingBook[];
  lastDirectorEvent: string | null;
  directorHushActive: boolean;
  directorAmbienceDuck: number;
  directorFakeoutCount: number;
  directorReliefCueCount: number;
  directorTier4Count: number;
  directorPitySec: number;
  lastContactCue: Tier4EventKind | null;
  lastContactOutcome: ContactResolutionOutcome | null;

  extinguishedLights: Record<string, boolean>;
  openDrawers: Record<string, boolean>;
  editedBooks: Record<string, BookRecord>;
  giftCandles: GiftCandleRecord[];
  echoes: RoomEchoRecord[];
  echoedChairs: Record<string, boolean>;

  readingLetter: Letter | null;
  readLetterCounts: Record<string, number>;
  readAnchorIds: string[];
  openBook: OpenBookState | null;
  placementDraft: PlacementDraft | null;
  navigatorOpen: boolean;
  settingsOpen: boolean;
  ledgerOpen: boolean;
  ledgerPageIndex: number;
  hintStrength: HintStrength;
  ledgerLines: Partial<Record<LetterThread, string[]>>;
  taskState: TaskEngineState;
  wards: ActiveWard[];
  wardPulseCount: number;
  isPointerLocked: boolean;
  debugOverlayOpen: boolean;

  scareIntensity: ScareIntensity;
  photosensitivityMode: boolean;
  reduceHeadBob: boolean;
  whisperSubtitles: boolean;
  qualityPreset: QualityPreset;
  fov: number;
  mouseSensitivity: number;
  monoAudio: boolean;
  adaptiveResolution: boolean;
  analyticsEnabled: boolean;
  keybinds: KeybindMap;
  activeSubtitle: SubtitleState | null;
  shownHints: Record<string, boolean>;
  activeHintToast: SubtitleState | null;
  progressHydrated: boolean;
  progressUserId: string | null;

  masterVolume: number;
  sfxVolume: number;
  ambienceVolume: number;
  audioMuted: boolean;

  mergeLetters: (incoming: Letter[]) => void;
  addLetter: (letter: Letter) => void;
  unlockSecretLetter: (letter: Letter) => void;
  mergeWorldStates: (records: WorldStateRecord[]) => void;
  applyWorldState: (record: WorldStateRecord) => void;
  hideLetterById: (letterId: string) => void;
  leaveGiftCandle: (cx: number, floor: number, cz: number, letterId?: string) => void;
  claimGiftCandle: (giftId: string) => { ok: boolean; reason?: string };
  emitRoomEcho: (kind: 'footstep' | 'chair', cx: number, floor: number, cz: number, chairId?: string) => void;
  syncCommunityFromShared: () => void;
  mergeBooks: (records: BookRecord[]) => void;
  upsertLocalBook: (record: BookRecord) => void;

  setCurrentChunk: (cx: number, cz: number, floor?: number) => void;
  setPlayerCoords: (x: number, z: number) => void;
  requestTeleport: (req: TeleportRequest) => void;
  clearTeleport: () => void;

  toggleCandle: () => void;
  setCrouching: (crouching: boolean) => void;
  setSprinting: (sprinting: boolean) => void;
  setNoise: (noise: number) => void;
  tickDreadDirector: (dt: number, signals: DreadSignalsInput) => void;
  triggerDreadSignal: (kind: DreadSignalEventKind, note?: string, dedupeKey?: string) => void;
  forceDirectorState: (state: DirectorState) => void;
  resetDreadDirector: () => void;
  markHauntingLookedAt: () => void;
  dismissHaunting: (reason: HauntingDismissReason) => void;
  emitWatcherBlinkCue: (x: number, y: number, z: number) => void;
  triggerInkThingFromBook: (
    bookKey: string,
    isEdited: boolean,
    source: 'opened' | 'written'
  ) => void;
  stepInkThing: (dt: number) => void;
  sitOnChair: (chair: SeatedState) => void;
  standUp: () => void;
  setHoveredInteractable: (item: HoveredInteractable | null) => void;
  setHoveredBookSlot: (slot: HoveredBookSlot | null) => void;

  toggleLight: (lightId: string, cx: number, cz: number) => void;
  toggleDrawer: (drawerId: string, cx: number, cz: number) => void;

  openBookModal: (info: OpenBookState) => void;
  closeBook: () => void;

  openLetter: (letter: Letter) => void;
  closeLetter: () => void;
  startWriting: (draft: PlacementDraft) => void;
  cancelWriting: () => void;
  setNavigatorOpen: (open: boolean) => void;
  setSettingsOpen: (open: boolean) => void;
  setLedgerOpen: (open: boolean) => void;
  toggleLedger: () => void;
  setLedgerPageIndex: (index: number) => void;
  setHintStrength: (strength: HintStrength) => void;
  addLedgerLine: (thread: LetterThread, line: string) => void;
  dispatchTaskEvent: (event: TaskGameEvent) => TaskStepResult;
  tickActiveTasks: (dt: number, cx: number, cz: number) => void;
  notifyLetterWritten: (body: string, cx: number, cz: number) => void;
  grantWard: (wardId: WardId, tier?: 1 | 2 | 3) => ActiveWard | null;
  tickWardWarmth: (dt: number) => void;
  applyWardLoss: (trigger: WardLossTrigger) => void;
  warmWardsGiftCandle: (seconds?: number) => void;
  resolveContact: (scare: ContactScareInput) => ContactResolutionResult;
  showHintOnce: (key: string, text: string, durationSec?: number) => void;
  inspectPlaque: (plaqueId: string) => void;
  hydratePlayerProgress: () => Promise<void>;
  setPointerLocked: (locked: boolean) => void;
  toggleDebugOverlay: () => void;

  setScareIntensity: (intensity: ScareIntensity) => void;
  setPhotosensitivityMode: (enabled: boolean) => void;
  setReduceHeadBob: (enabled: boolean) => void;
  setWhisperSubtitles: (enabled: boolean) => void;
  setQualityPreset: (preset: QualityPreset) => void;
  setFov: (fov: number) => void;
  setMouseSensitivity: (sens: number) => void;
  setMonoAudioEnabled: (mono: boolean) => void;
  setAdaptiveResolution: (enabled: boolean) => void;
  setAnalyticsOptIn: (enabled: boolean) => void;
  rebindControl: (action: KeybindAction, code: string) => void;
  resetKeybinds: () => void;
  clearSubtitle: () => void;

  setMasterVolume: (volume: number) => void;
  setSfxVolume: (volume: number) => void;
  setAmbienceVolume: (volume: number) => void;
  setAudioMuted: (muted: boolean) => void;
  toggleAudioMuted: () => void;
}

const directorEngine = createDreadDirector(
  getKnobsForScareIntensity(initialAccess.scareIntensity)
);

const CUE_SUBTITLES: Partial<Record<DirectorCueKind, string>> = {
  tier0_creak: '[distant timber creaks]',
  tier0_wind_sigh: '[cold draft whispers along the shelves]',
  tier0_settle: '[old stone settles overhead]',
  tier1_creak: '[floorboard groans nearby]',
  tier1_paper_rustle: '[pages flutter in the dark]',
  tier1_book_fall: '[a heavy book drops from a shelf]',
  tier1_door_open: '[a drawer slides open nearby]',
  tier1_footsteps_behind: '[footsteps echo behind you]',
  tier1_peripheral_glimpse: '[something shifts at the edge of the light]',
  shadow_footstep: '[soft step behind you]',
  watcher_blink: '[dry lids blink in the dark]',
  tier2_fakeout: '[a sharp exhale fades into creaking wood]',
  tier3_still_reader: '[something stands still in the aisle]',
  tier4_contact: '[cold hands catch your sleeve in the dark]',
  tier4_ward_saved: '[your ward flares gold and turns the dark aside]',
  hell_tomas: getHellSetPieceBeat(0).subtitle,
  peak_hush: '[the library falls dead silent]',
  relief_warm: '[warmth returns to the aisle]',
};

function getCueSubtitle(cue: DirectorCue): string | undefined {
  if (cue.kind === 'hell_tomas') {
    return cue.beatSubtitle ?? getHellSetPieceBeat(0).subtitle;
  }
  if (cue.kind === 'tier3_still_reader') {
    if (cue.variant === 'seated') return '[something sits hunched in the dark]';
    if (cue.variant === 'hanging') return '[chains creak overhead]';
  }
  if (cue.kind === 'tier4_ward_saved') {
    if (cue.comicEffect) return '[a ward chimes brightly—the figure pauses and waves]';
    if (cue.contactOutcome === 'half_strength') return '[a ward cracks as it halves the blow]';
  }
  return CUE_SUBTITLES[cue.kind];
}

function flushDirectorCues(includeSubtitles: boolean): {
  openedDrawerId?: string;
  subtitleText?: string;
  hellTomasTriggered: boolean;
} {
  let openedDrawerId: string | undefined;
  let subtitleText: string | undefined;
  let hellTomasTriggered = false;
  for (let i = 0; i < directorEngine.pendingCues.length; i++) {
    const cue = directorEngine.pendingCues[i];
    playDirectorCue(cue);
    if (cue.kind === 'tier1_door_open' && cue.drawerId) {
      openedDrawerId = cue.drawerId;
    }
    if (cue.kind === 'hell_tomas') {
      hellTomasTriggered = true;
    }
    if (includeSubtitles) {
      const caption = getCueSubtitle(cue);
      if (caption) subtitleText = caption;
    }
  }
  directorEngine.pendingCues.length = 0;
  return { openedDrawerId, subtitleText, hellTomasTriggered };
}

function appendLedgerLineIfMissing(
  ledgerLines: Partial<Record<LetterThread, string[]>>,
  thread: LetterThread,
  line: string
): Partial<Record<LetterThread, string[]>> | null {
  const existing = ledgerLines[thread] ?? [];
  if (existing.includes(line)) return null;
  return { ...ledgerLines, [thread]: [...existing, line] };
}

function updateAccessFields(
  state: VeyluneState,
  patch: Partial<PersistedAccessibilitySettings>
): PersistedAccessibilitySettings {
  const next: PersistedAccessibilitySettings = {
    scareIntensity: patch.scareIntensity ?? state.scareIntensity,
    photosensitivityMode: patch.photosensitivityMode ?? state.photosensitivityMode,
    reduceHeadBob: patch.reduceHeadBob ?? state.reduceHeadBob,
    whisperSubtitles: patch.whisperSubtitles ?? state.whisperSubtitles,
    hintStrength: patch.hintStrength ?? state.hintStrength,
    qualityPreset: patch.qualityPreset ?? state.qualityPreset,
  };
  persistAccessibilitySettings(next);
  return next;
}

function syncAmbienceDuckFromDirector(prevDuck: number, prevState: DirectorState): void {
  if (
    directorEngine.ambienceDuckTarget === prevDuck &&
    directorEngine.state === prevState
  ) {
    return;
  }
  const rampSec =
    directorEngine.state === 'Relief'
      ? 2.2
      : directorEngine.state === 'Peak'
        ? 0.45
        : 0.35;
  setAmbienceDuck(directorEngine.ambienceDuckTarget, rampSec);
}

function dismissBlockedEntities(): void {
  dismissActiveHaunting(directorEngine, 'blocked');
  dismissActiveStillReader(directorEngine);
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function snapshotCooldowns(cd: DirectorCooldowns): DirectorCooldowns {
  return {
    tier1: round1(cd.tier1),
    tier2: round1(cd.tier2),
    tier3: round1(cd.tier3),
    tier4: round1(cd.tier4),
    hell: round1(cd.hell),
    postPeakContact: round1(cd.postPeakContact),
  };
}

function cooldownsEqual(a: DirectorCooldowns, b: DirectorCooldowns): boolean {
  return (
    a.tier1 === b.tier1 &&
    a.tier2 === b.tier2 &&
    a.tier3 === b.tier3 &&
    a.tier4 === b.tier4 &&
    a.hell === b.hell &&
    a.postPeakContact === b.postPeakContact
  );
}

function signalsEqual(a: DirectorSignalSummary, b: DirectorSignalSummary): boolean {
  return (
    a.candleDark === b.candleDark &&
    a.roomLit === b.roomLit &&
    a.roomDark === b.roomDark &&
    a.lowWax === b.lowWax &&
    a.sprinting === b.sprinting &&
    a.seated === b.seated &&
    a.farFromLight === b.farFromLight &&
    a.markedNear === b.markedNear &&
    a.markedCloseLos === b.markedCloseLos &&
    a.quietTimeActive === b.quietTimeActive &&
    a.minDread === b.minDread &&
    round2(a.netPerSec) === round2(b.netPerSec)
  );
}

const MAX_CACHED_PLAYER_LETTERS = 256;

const initialCommunity = loadSharedCommunitySnapshot();

export const useVeyluneStore = create<VeyluneState>((set, get) => ({
  letters: initialCommunity.letters,
  secretLetters: initialProgress?.secretLetters ?? [],
  currentChunk: [0, 0],
  currentFloor: 0,
  playerCoords: [0, 4],
  teleportRequest: null,

  candleLit: true,
  isCrouching: false,
  isSprinting: false,
  noise: 0,
  hellActive: false,
  seatedChair: null,
  hoveredInteractable: null,
  hoveredBookSlot: null,

  dread: directorEngine.dread,
  directorState: directorEngine.state,
  directorTokens: directorEngine.tokens,
  directorCooldowns: snapshotCooldowns(directorEngine.cooldowns),
  directorSignals: { ...directorEngine.lastSignals },
  directorEvents: [],
  directorSessionTimeSec: 0,
  directorStateTimeSec: 0,
  activeHaunting: directorEngine.activeHaunting,
  activeStillReader: directorEngine.activeStillReader,
  activeInkThing: null,
  fallingBooks: directorEngine.activeFallingBooks,
  lastDirectorEvent: directorEngine.lastEventSummary,
  directorHushActive: directorEngine.prePeakHushActive || directorEngine.state === 'Peak',
  directorAmbienceDuck: directorEngine.ambienceDuckTarget,
  directorFakeoutCount: directorEngine.fakeoutCount,
  directorReliefCueCount: directorEngine.reliefCueCount,
  directorTier4Count: directorEngine.tier4Count,
  directorPitySec: Math.floor(directorEngine.activePlayWithoutT4Sec),
  lastContactCue: directorEngine.lastContactCue,
  lastContactOutcome: directorEngine.lastContactOutcome,

  extinguishedLights: {},
  openDrawers: {},
  editedBooks: {},
  giftCandles: initialCommunity.giftCandles,
  echoes: initialCommunity.echoes,
  echoedChairs: Object.fromEntries(
    initialCommunity.echoes
      .filter((e) => e.kind === 'chair' && e.chairId)
      .map((e) => [e.chairId as string, true])
  ),

  readingLetter: null,
  readLetterCounts: initialProgress?.readLetterCounts ?? {},
  readAnchorIds: initialProgress?.readAnchorIds ?? [],
  openBook: null,
  placementDraft: null,
  navigatorOpen: false,
  settingsOpen: false,
  ledgerOpen: false,
  shownHints: initialProgress?.shownHints ?? {},
  activeHintToast: null,
  progressHydrated: false,
  progressUserId: null,
  ledgerPageIndex: 0,
  hintStrength: initialAccess.hintStrength,
  ledgerLines: initialProgress?.ledgerLines ?? {},
  taskState: initialProgress?.taskState ?? createInitialTaskEngineState(),
  wards: initialProgress?.wards ?? [],
  wardPulseCount: 0,
  isPointerLocked: false,
  debugOverlayOpen: false,

  scareIntensity: initialAccess.scareIntensity,
  photosensitivityMode: initialAccess.photosensitivityMode,
  reduceHeadBob: initialAccess.reduceHeadBob,
  whisperSubtitles: initialAccess.whisperSubtitles,
  qualityPreset: initialAccess.qualityPreset,
  fov: initialUx.fov,
  mouseSensitivity: initialUx.mouseSensitivity,
  monoAudio: initialUx.monoAudio,
  adaptiveResolution: initialUx.adaptiveResolution,
  analyticsEnabled: isAnalyticsEnabled(),
  keybinds: initialUx.keybinds,
  activeSubtitle: null,

  masterVolume: initialAudio.masterVolume,
  sfxVolume: initialAudio.sfxVolume,
  ambienceVolume: initialAudio.ambienceVolume,
  audioMuted: initialAudio.audioMuted,

  mergeLetters: (incoming) =>
    set((state) => {
      const map = new Map<string, Letter>();
      for (const l of state.letters) {
        if (!isTimeCapsuleExpired(l.expires_at)) map.set(l.id, l);
      }
      for (const l of incoming) {
        if (isTimeCapsuleExpired(l.expires_at)) continue;
        if (map.has(l.id)) map.delete(l.id);
        map.set(l.id, l);
      }
      const next = Array.from(map.values());
      return {
        letters:
          next.length > MAX_CACHED_PLAYER_LETTERS
            ? next.slice(next.length - MAX_CACHED_PLAYER_LETTERS)
            : next,
      };
    }),
  addLetter: (letter) =>
    set((state) => {
      if (isTimeCapsuleExpired(letter.expires_at)) return state;
      if (state.letters.some((l) => l.id === letter.id)) return state;
      const next = [...state.letters, letter];
      return {
        letters:
          next.length > MAX_CACHED_PLAYER_LETTERS
            ? next.slice(next.length - MAX_CACHED_PLAYER_LETTERS)
            : next,
      };
    }),
  hideLetterById: (letterId) =>
    set((state) => {
      if (
        letterId.startsWith('anchor_') ||
        letterId.startsWith('lore_') ||
        letterId.startsWith('secret_') ||
        letterId.startsWith('first_')
      ) {
        return state;
      }
      return {
        letters: state.letters.filter((l) => l.id !== letterId),
        readingLetter: state.readingLetter?.id === letterId ? null : state.readingLetter,
      };
    }),
  unlockSecretLetter: (letter) =>
    set((state) =>
      state.secretLetters.some((l) => l.id === letter.id)
        ? state
        : { secretLetters: [...state.secretLetters, letter] }
    ),

  mergeWorldStates: (records) =>
    set((state) => {
      const lights = { ...state.extinguishedLights };
      const drawers = { ...state.openDrawers };
      for (const r of records) {
        if (r.kind === 'light') lights[r.object_id] = r.state;
        if (r.kind === 'drawer') drawers[r.object_id] = r.state;
      }
      const parsed = parseCommunityWorldStates(records);
      const giftMap = new Map(state.giftCandles.map((g) => [g.id, g]));
      for (const g of parsed.giftCandles) giftMap.set(g.id, g);
      const echoMap = new Map(state.echoes.map((e) => [e.id, e]));
      const nextChairs = { ...state.echoedChairs };
      for (const e of parsed.echoes) {
        echoMap.set(e.id, e);
        if (e.kind === 'chair' && e.chairId) nextChairs[e.chairId] = true;
      }
      return {
        extinguishedLights: lights,
        openDrawers: drawers,
        giftCandles: Array.from(giftMap.values()),
        echoes: Array.from(echoMap.values()),
        echoedChairs: nextChairs,
      };
    }),
  applyWorldState: (r) =>
    set((state) => {
      const parsed = parseCommunityWorldStates([r]);
      let nextGifts = state.giftCandles;
      let nextEchoes = state.echoes;
      let nextChairs = state.echoedChairs;
      if (parsed.giftCandles.length > 0) {
        const g = parsed.giftCandles[0];
        nextGifts = [...state.giftCandles.filter((x) => x.id !== g.id), g];
      }
      if (parsed.echoes.length > 0) {
        const e = parsed.echoes[0];
        nextEchoes = [...state.echoes.filter((x) => x.id !== e.id), e];
        if (e.kind === 'chair' && e.chairId) {
          nextChairs = { ...state.echoedChairs, [e.chairId]: true };
        }
      }
      if (r.kind === 'light') {
        return {
          extinguishedLights: { ...state.extinguishedLights, [r.object_id]: r.state },
          giftCandles: nextGifts,
          echoes: nextEchoes,
          echoedChairs: nextChairs,
        };
      }
      return {
        openDrawers: { ...state.openDrawers, [r.object_id]: r.state },
        giftCandles: nextGifts,
        echoes: nextEchoes,
        echoedChairs: nextChairs,
      };
    }),

  leaveGiftCandle: (cx, floor, cz, letterId) => {
    const id = makeGiftCandleObjectId(cx, floor, cz, letterId);
    const gift: GiftCandleRecord = {
      id,
      cx,
      floor,
      cz,
      letterId,
      active: true,
      createdAt: Date.now(),
    };
    set((state) => ({
      giftCandles: [...state.giftCandles.filter((g) => g.id !== id), gift],
      activeSubtitle: state.whisperSubtitles
        ? {
            text: '[you set a small gift candle down for whoever follows]',
            expiresAt: directorEngine.sessionTimeSec + 2.8,
          }
        : state.activeSubtitle,
    }));
    publishSharedGiftCandle(gift);
    void upsertWorldState({
      object_id: id,
      chunk_x: cx,
      chunk_y: floor,
      chunk_z: cz,
      kind: 'light',
      state: true,
    });
  },

  claimGiftCandle: (giftId) => {
    const state = get();
    const target = state.giftCandles.find((g) => g.id === giftId && g.active);
    if (!target) {
      return { ok: false, reason: 'No active gift candle found.' };
    }
    if (state.wards.length === 0) {
      return {
        ok: false,
        reason: 'A gift candle only warms an existing ward — obtain a ward first.',
      };
    }
    const nextWards = addGiftCandleWarmth(state.wards, GIFT_CANDLE_WARMTH_SEC);
    const updatedGift: GiftCandleRecord = { ...target, active: false };
    set({
      wards: nextWards,
      wardPulseCount: state.wardPulseCount + 1,
      giftCandles: [...state.giftCandles.filter((g) => g.id !== giftId), updatedGift],
      activeSubtitle: state.whisperSubtitles
        ? {
            text: '[the small gift candle warms your ward]',
            expiresAt: directorEngine.sessionTimeSec + 3.0,
          }
        : state.activeSubtitle,
    });
    publishSharedGiftCandle(updatedGift);
    void upsertWorldState({
      object_id: updatedGift.id,
      chunk_x: updatedGift.cx,
      chunk_y: updatedGift.floor,
      chunk_z: updatedGift.cz,
      kind: 'light',
      state: false,
    });
    return { ok: true };
  },

  emitRoomEcho: (kind, cx, floor, cz, chairId) => {
    const id =
      kind === 'chair' && chairId
        ? makeEchoChairObjectId(chairId)
        : makeEchoStepObjectId(cx, floor, cz);
    const echo: RoomEchoRecord = {
      id,
      kind,
      cx,
      floor,
      cz,
      chairId,
      createdAt: Date.now(),
    };
    set((state) => ({
      echoes: [...state.echoes.filter((e) => e.id !== id), echo],
      echoedChairs:
        kind === 'chair' && chairId
          ? { ...state.echoedChairs, [chairId]: true }
          : state.echoedChairs,
    }));
    publishSharedEcho(echo);
    void upsertWorldState({
      object_id: id,
      chunk_x: cx,
      chunk_y: floor,
      chunk_z: cz,
      kind: kind === 'chair' ? 'drawer' : 'light',
      state: true,
    });
  },

  syncCommunityFromShared: () => {
    const snap = loadSharedCommunitySnapshot();
    set((state) => {
      const letterMap = new Map<string, Letter>();
      for (const l of state.letters) {
        if (!isTimeCapsuleExpired(l.expires_at)) letterMap.set(l.id, l);
      }
      for (const l of snap.letters) {
        if (!isTimeCapsuleExpired(l.expires_at)) letterMap.set(l.id, l);
      }
      const nextChairs = { ...state.echoedChairs };
      for (const e of snap.echoes) {
        if (e.kind === 'chair' && e.chairId) nextChairs[e.chairId] = true;
      }
      return {
        letters: Array.from(letterMap.values()),
        giftCandles: snap.giftCandles,
        echoes: snap.echoes,
        echoedChairs: nextChairs,
      };
    });
  },

  mergeBooks: (records) =>
    set((state) => {
      const next = { ...state.editedBooks };
      for (const b of records) next[b.book_key] = b;
      return { editedBooks: next };
    }),
  upsertLocalBook: (record) =>
    set((state) => ({
      editedBooks: { ...state.editedBooks, [record.book_key]: record },
      openBook:
        state.openBook?.bookKey === record.book_key
          ? {
              ...state.openBook,
              title: record.title,
              author: record.author || 'Anonymous',
              content: record.content,
              isEdited: true,
            }
          : state.openBook,
    })),

  setCurrentChunk: (cx, cz, floor) => {
    const prevState = get();
    const nextFloor = floor ?? prevState.currentFloor;
    if (
      prevState.currentChunk[0] === cx &&
      prevState.currentChunk[1] === cz &&
      prevState.currentFloor === nextFloor
    ) {
      return;
    }
    setRoomToneForArchetype(getChunkLayout(cx, cz, nextFloor).archetype);
    const minDread = computeDepthMinDread(nextFloor, directorEngine.knobs.depthSlope);
    directorEngine.lastSignals.minDread = minDread;
    if (directorEngine.dread < minDread) {
      directorEngine.dread = minDread;
    }

    const hasRemoteStepEcho = prevState.echoes.some(
      (e) => e.kind === 'footstep' && e.cx === cx && e.floor === nextFloor && e.cz === cz
    );
    let subtitleUpdate: SubtitleState | null | undefined;
    if (hasRemoteStepEcho && prevState.scareIntensity !== 'off') {
      directorEngine.cueSeq += 1;
      const played = playDirectorCue({
        id: directorEngine.cueSeq,
        tier: 1,
        kind: 'shadow_footstep',
        eventKind: 'footsteps_behind',
        x: cx * CHUNK_SIZE + 3.2,
        y: nextFloor * WALL_HEIGHT + 0.1,
        z: cz * CHUNK_SIZE - 3.5,
        timeSec: Math.round(directorEngine.sessionTimeSec * 10) / 10,
      });
      if (played && prevState.whisperSubtitles && !prevState.activeSubtitle) {
        subtitleUpdate = {
          text: '[faint echoing footsteps linger from an earlier visitor]',
          expiresAt: directorEngine.sessionTimeSec + 2.6,
        };
      }
    }

    set({
      currentChunk: [cx, cz],
      currentFloor: nextFloor,
      dread: round2(directorEngine.dread),
      directorSignals: { ...directorEngine.lastSignals },
      activeInkThing: prevState.currentFloor !== nextFloor ? null : prevState.activeInkThing,
      ...(subtitleUpdate ? { activeSubtitle: subtitleUpdate } : {}),
    });

    // Leave anonymous footstep echo trace when stepping into rooms away from origin spawn
    if (Math.abs(cx) + Math.abs(cz) + Math.abs(nextFloor) > 0) {
      get().emitRoomEcho('footstep', cx, nextFloor, cz);
    }
  },
  setPlayerCoords: (x, z) =>
    set((state) =>
      state.playerCoords[0] === x && state.playerCoords[1] === z
        ? state
        : { playerCoords: [x, z] }
    ),
  requestTeleport: (teleportRequest) => {
    dismissBlockedEntities();
    set({
      teleportRequest,
      seatedChair: null,
      isCrouching: false,
      isSprinting: false,
      noise: 0,
      navigatorOpen: false,
      readingLetter: null,
      openBook: null,
      placementDraft: null,
      activeHaunting: null,
      activeStillReader: null,
      activeInkThing: null,
    });
  },
  clearTeleport: () => set({ teleportRequest: null }),

  toggleCandle: () =>
    set((s) => {
      const candleLit = !s.candleLit;
      setCandleDroneLit(candleLit);
      return { candleLit };
    }),
  setCrouching: (isCrouching) =>
    set((s) => (s.isCrouching === isCrouching ? s : { isCrouching })),
  setSprinting: (isSprinting) =>
    set((s) => (s.isSprinting === isSprinting ? s : { isSprinting })),
  setNoise: (noise) =>
    set((s) => {
      const clamped = Number.isFinite(noise) ? Math.max(0, Math.min(1, noise)) : 0;
      const quantized = Math.round(clamped * 100) / 100;
      return Math.abs(s.noise - quantized) < 0.01 ? s : { noise: quantized };
    }),
  tickDreadDirector: (dt, signals) => {
    const s = get();
    const prevDuck = s.directorAmbienceDuck;
    const prevState = s.directorState;
    const stepRes = stepDreadDirector(directorEngine, signals, dt);
    const { openedDrawerId, subtitleText, hellTomasTriggered } = flushDirectorCues(s.whisperSubtitles);
    syncAmbienceDuckFromDirector(prevDuck, prevState);

    const wardRes = stepRes.wardResolution;
    const wardAbsorbed = Boolean(wardRes && wardRes.outcome !== 'full');
    const wardsChanged = Boolean(wardAbsorbed && wardRes && wardRes.nextWards !== s.wards);
    const nextPitySec = Math.floor(directorEngine.activePlayWithoutT4Sec);
    const wardSpecialSubtitle = wardRes?.binderTrapTriggered
      ? '[a ward held, yet an iron latch clicked shut behind you]'
      : wardRes?.cancelledFully
        ? "[the Keeper's seal dissolves the apparition cleanly]"
        : null;
    const mergedSubtitleText = subtitleText ?? wardSpecialSubtitle;

    const nextSubtitle: SubtitleState | null = !s.whisperSubtitles
      ? null
      : mergedSubtitleText
        ? { text: mergedSubtitleText, expiresAt: directorEngine.sessionTimeSec + 3.2 }
        : s.activeSubtitle && directorEngine.sessionTimeSec >= s.activeSubtitle.expiresAt
          ? null
          : s.activeSubtitle;
    const subtitleChanged = nextSubtitle !== s.activeSubtitle;

    const nextHintToast: SubtitleState | null =
      s.activeHintToast && directorEngine.sessionTimeSec >= s.activeHintToast.expiresAt
        ? null
        : s.activeHintToast;
    const hintToastChanged = nextHintToast !== s.activeHintToast;

    const nextDread = round2(directorEngine.dread);
    const nextCooldowns = snapshotCooldowns(directorEngine.cooldowns);
    const nextSessionSec = Math.floor(directorEngine.sessionTimeSec);
    const nextStateSec = Math.floor(directorEngine.stateTimeSec);
    const nextHushActive =
      directorEngine.prePeakHushActive || directorEngine.state === 'Peak';
    const nextAmbienceDuck = directorEngine.ambienceDuckTarget;
    const signalsChanged = !signalsEqual(s.directorSignals, directorEngine.lastSignals);
    const cooldownsChanged = !cooldownsEqual(s.directorCooldowns, nextCooldowns);
    const hauntingChanged = directorEngine.activeHaunting !== s.activeHaunting;
    const stillReaderChanged = directorEngine.activeStillReader !== s.activeStillReader;
    const fallingBooksChanged = directorEngine.activeFallingBooks !== s.fallingBooks;
    const hellChanged = directorEngine.hellActive !== s.hellActive;
    const baseLedgerLines =
      (hellChanged && directorEngine.hellActive) || hellTomasTriggered
        ? appendLedgerLineIfMissing(s.ledgerLines, TOMAS_HELL_LEDGER_THREAD, TOMAS_HELL_LEDGER_LINE)
        : null;
    const nextTomasLedgerLines = wardRes?.binderTrapTriggered
      ? appendLedgerLineIfMissing(
          baseLedgerLines ?? s.ledgerLines,
          'betrayal',
          'The Binder’s ribbon turned the scare aside, yet somewhere behind you a brass latch clicked shut.'
        )
      : baseLedgerLines;
    const lastEventChanged = directorEngine.lastEventSummary !== s.lastDirectorEvent;
    const drawerChanged = Boolean(openedDrawerId && !s.openDrawers[openedDrawerId]);
    const eventsChanged =
      s.directorEvents.length !== directorEngine.events.length ||
      s.directorEvents[s.directorEvents.length - 1] !==
        directorEngine.events[directorEngine.events.length - 1];

    if (
      nextDread === s.dread &&
      directorEngine.state === s.directorState &&
      directorEngine.tokens === s.directorTokens &&
      nextHushActive === s.directorHushActive &&
      nextAmbienceDuck === s.directorAmbienceDuck &&
      directorEngine.fakeoutCount === s.directorFakeoutCount &&
      directorEngine.reliefCueCount === s.directorReliefCueCount &&
      directorEngine.tier4Count === s.directorTier4Count &&
      nextPitySec === s.directorPitySec &&
      directorEngine.lastContactCue === s.lastContactCue &&
      directorEngine.lastContactOutcome === s.lastContactOutcome &&
      !wardsChanged &&
      !cooldownsChanged &&
      !signalsChanged &&
      !hauntingChanged &&
      !stillReaderChanged &&
      !fallingBooksChanged &&
      !hellChanged &&
      !nextTomasLedgerLines &&
      !lastEventChanged &&
      !drawerChanged &&
      !eventsChanged &&
      !subtitleChanged &&
      !hintToastChanged &&
      nextSessionSec === s.directorSessionTimeSec &&
      nextStateSec === s.directorStateTimeSec
    ) {
      return;
    }

    set({
      ...(subtitleChanged ? { activeSubtitle: nextSubtitle } : {}),
      ...(hintToastChanged ? { activeHintToast: nextHintToast } : {}),
      ...(nextDread !== s.dread ? { dread: nextDread } : {}),
      ...(directorEngine.state !== s.directorState ? { directorState: directorEngine.state } : {}),
      ...(directorEngine.tokens !== s.directorTokens
        ? { directorTokens: directorEngine.tokens }
        : {}),
      ...(nextHushActive !== s.directorHushActive ? { directorHushActive: nextHushActive } : {}),
      ...(nextAmbienceDuck !== s.directorAmbienceDuck
        ? { directorAmbienceDuck: nextAmbienceDuck }
        : {}),
      ...(directorEngine.fakeoutCount !== s.directorFakeoutCount
        ? { directorFakeoutCount: directorEngine.fakeoutCount }
        : {}),
      ...(directorEngine.reliefCueCount !== s.directorReliefCueCount
        ? { directorReliefCueCount: directorEngine.reliefCueCount }
        : {}),
      ...(directorEngine.tier4Count !== s.directorTier4Count
        ? { directorTier4Count: directorEngine.tier4Count }
        : {}),
      ...(nextPitySec !== s.directorPitySec ? { directorPitySec: nextPitySec } : {}),
      ...(directorEngine.lastContactCue !== s.lastContactCue
        ? { lastContactCue: directorEngine.lastContactCue }
        : {}),
      ...(directorEngine.lastContactOutcome !== s.lastContactOutcome
        ? { lastContactOutcome: directorEngine.lastContactOutcome }
        : {}),
      ...(wardsChanged && wardRes ? { wards: wardRes.nextWards } : {}),
      ...(wardAbsorbed ? { wardPulseCount: s.wardPulseCount + 1 } : {}),
      ...(cooldownsChanged ? { directorCooldowns: nextCooldowns } : {}),
      ...(signalsChanged
        ? {
            directorSignals: {
              ...directorEngine.lastSignals,
              raisePerSec: round2(directorEngine.lastSignals.raisePerSec),
              lowerPerSec: round2(directorEngine.lastSignals.lowerPerSec),
              netPerSec: round2(directorEngine.lastSignals.netPerSec),
            },
          }
        : {}),
      ...(hauntingChanged ? { activeHaunting: directorEngine.activeHaunting } : {}),
      ...(stillReaderChanged ? { activeStillReader: directorEngine.activeStillReader } : {}),
      ...(fallingBooksChanged ? { fallingBooks: directorEngine.activeFallingBooks } : {}),
      ...(hellChanged ? { hellActive: directorEngine.hellActive } : {}),
      ...(nextTomasLedgerLines ? { ledgerLines: nextTomasLedgerLines } : {}),
      ...(lastEventChanged ? { lastDirectorEvent: directorEngine.lastEventSummary } : {}),
      ...(drawerChanged && openedDrawerId
        ? { openDrawers: { ...s.openDrawers, [openedDrawerId]: true } }
        : {}),
      ...(eventsChanged ? { directorEvents: [...directorEngine.events] } : {}),
      ...(nextSessionSec !== s.directorSessionTimeSec
        ? { directorSessionTimeSec: nextSessionSec }
        : {}),
      ...(nextStateSec !== s.directorStateTimeSec ? { directorStateTimeSec: nextStateSec } : {}),
    });
  },
  triggerDreadSignal: (kind, note, dedupeKey) => {
    const s = get();
    const prevDuck = s.directorAmbienceDuck;
    const prevState = s.directorState;
    const allowHell =
      s.isPointerLocked &&
      !s.seatedChair &&
      !s.readingLetter &&
      !s.openBook &&
      !s.placementDraft &&
      !s.navigatorOpen &&
      !s.settingsOpen &&
      !s.ledgerOpen;
    const applied = applyDreadSignal(directorEngine, kind, note, dedupeKey, {
      allowHell,
      floor: s.currentFloor,
    });
    if (!applied) return;
    const { subtitleText, hellTomasTriggered } = flushDirectorCues(s.whisperSubtitles);
    const nextTomasLedgerLines =
      hellTomasTriggered || directorEngine.hellActive
        ? appendLedgerLineIfMissing(s.ledgerLines, TOMAS_HELL_LEDGER_THREAD, TOMAS_HELL_LEDGER_LINE)
        : null;
    syncAmbienceDuckFromDirector(prevDuck, prevState);
    set({
      dread: round2(directorEngine.dread),
      directorState: directorEngine.state,
      directorTokens: directorEngine.tokens,
      directorCooldowns: snapshotCooldowns(directorEngine.cooldowns),
      directorEvents: [...directorEngine.events],
      directorStateTimeSec: Math.floor(directorEngine.stateTimeSec),
      activeHaunting: directorEngine.activeHaunting,
      activeStillReader: directorEngine.activeStillReader,
      hellActive: directorEngine.hellActive,
      ...(nextTomasLedgerLines ? { ledgerLines: nextTomasLedgerLines } : {}),
      lastDirectorEvent: directorEngine.lastEventSummary,
      directorHushActive: directorEngine.prePeakHushActive || directorEngine.state === 'Peak',
      directorAmbienceDuck: directorEngine.ambienceDuckTarget,
      directorFakeoutCount: directorEngine.fakeoutCount,
      directorReliefCueCount: directorEngine.reliefCueCount,
      ...(subtitleText && s.whisperSubtitles
        ? { activeSubtitle: { text: subtitleText, expiresAt: directorEngine.sessionTimeSec + 3.2 } }
        : {}),
    });
  },
  forceDirectorState: (targetState) => {
    const s = get();
    const prevDuck = s.directorAmbienceDuck;
    const prevState = s.directorState;
    forceDirectorEngineState(directorEngine, targetState);
    const { subtitleText } = flushDirectorCues(s.whisperSubtitles);
    syncAmbienceDuckFromDirector(prevDuck, prevState);
    set({
      dread: round2(directorEngine.dread),
      directorState: directorEngine.state,
      directorTokens: directorEngine.tokens,
      directorCooldowns: snapshotCooldowns(directorEngine.cooldowns),
      directorEvents: [...directorEngine.events],
      directorStateTimeSec: Math.floor(directorEngine.stateTimeSec),
      activeHaunting: directorEngine.activeHaunting,
      activeStillReader: directorEngine.activeStillReader,
      hellActive: directorEngine.hellActive,
      lastDirectorEvent: directorEngine.lastEventSummary,
      directorHushActive: directorEngine.prePeakHushActive || directorEngine.state === 'Peak',
      directorAmbienceDuck: directorEngine.ambienceDuckTarget,
      directorFakeoutCount: directorEngine.fakeoutCount,
      directorReliefCueCount: directorEngine.reliefCueCount,
      ...(subtitleText && s.whisperSubtitles
        ? { activeSubtitle: { text: subtitleText, expiresAt: directorEngine.sessionTimeSec + 3.2 } }
        : {}),
    });
  },
  resetDreadDirector: () => {
    Object.assign(
      directorEngine,
      createDreadDirector(getKnobsForScareIntensity(get().scareIntensity))
    );
    setAmbienceDuck(1, 0.15);
    set({
      dread: 0,
      directorState: directorEngine.state,
      directorTokens: directorEngine.tokens,
      directorCooldowns: snapshotCooldowns(directorEngine.cooldowns),
      directorSignals: { ...directorEngine.lastSignals },
      directorEvents: [],
      directorSessionTimeSec: 0,
      directorStateTimeSec: 0,
      activeHaunting: null,
      activeStillReader: null,
      hellActive: false,
      fallingBooks: [],
      lastDirectorEvent: null,
      directorHushActive: false,
      directorAmbienceDuck: 1,
      directorFakeoutCount: 0,
      directorReliefCueCount: 0,
      directorTier4Count: 0,
      directorPitySec: 0,
      lastContactCue: null,
      lastContactOutcome: null,
      activeSubtitle: null,
    });
  },
  markHauntingLookedAt: () => {
    if (markDirectorHauntingLookedAt(directorEngine)) {
      set({ activeHaunting: directorEngine.activeHaunting });
    }
  },
  dismissHaunting: (reason) => {
    if (dismissActiveHaunting(directorEngine, reason)) {
      set({ activeHaunting: null });
    }
  },
  emitWatcherBlinkCue: (x, y, z) => {
    const s = get();
    if (s.scareIntensity === 'off') return;
    directorEngine.cueSeq += 1;
    const played = playDirectorCue({
      id: directorEngine.cueSeq,
      tier: 2,
      kind: 'watcher_blink',
      eventKind: 'watcher_blink',
      x,
      y,
      z,
      timeSec: Math.round(directorEngine.sessionTimeSec * 10) / 10,
      hauntingKind: 'eyes',
    });
    if (played && s.whisperSubtitles && !s.activeSubtitle) {
      const caption = CUE_SUBTITLES.watcher_blink;
      if (caption) {
        set({
          activeSubtitle: { text: caption, expiresAt: directorEngine.sessionTimeSec + 2.4 },
        });
      }
    }
  },
  triggerInkThingFromBook: (bookKey, isEdited, source) => {
    const s = get();
    if (!canSpawnInkThingFromBook({ bookKey, isEdited }, s.currentFloor)) return;
    if (s.scareIntensity === 'off') return;
    const ink = createActiveInkThing({
      bookKey,
      floor: s.currentFloor,
      x: s.playerCoords[0],
      z: s.playerCoords[1],
      source,
    });
    set({
      activeInkThing: ink,
      activeSubtitle: s.whisperSubtitles
        ? {
            text: '[wet ink beads upward from the page]',
            expiresAt: directorEngine.sessionTimeSec + 3.2,
          }
        : s.activeSubtitle,
    });
    if (source === 'opened') {
      get().applyWardLoss('wet_book');
    }
  },
  stepInkThing: (dt) =>
    set((state) => {
      if (!state.activeInkThing) return state;
      const next = stepActiveInkThing(state.activeInkThing, dt);
      return next === state.activeInkThing ? state : { activeInkThing: next };
    }),
  sitOnChair: (seatedChair) => {
    dismissBlockedEntities();
    set({
      seatedChair,
      isCrouching: false,
      isSprinting: false,
      activeHaunting: null,
      activeStillReader: null,
    });
    const { cx, cz } = getChunkCoords(
      seatedChair.seatPos[0],
      seatedChair.seatPos[1],
      seatedChair.seatPos[2]
    );
    get().dispatchTaskEvent({ kind: 'chair_sat', chairId: seatedChair.chairId, cx, cz });
    get().emitRoomEcho('chair', cx, get().currentFloor, cz, seatedChair.chairId);
  },
  standUp: () => set({ seatedChair: null }),
  setHoveredInteractable: (hoveredInteractable) =>
    set((state) =>
      state.hoveredInteractable?.id === hoveredInteractable?.id &&
      state.hoveredInteractable?.label === hoveredInteractable?.label
        ? state
        : { hoveredInteractable }
    ),
  setHoveredBookSlot: (hoveredBookSlot) =>
    set((state) =>
      state.hoveredBookSlot?.bookKey === hoveredBookSlot?.bookKey
        ? state
        : { hoveredBookSlot }
    ),

  toggleLight: (lightId, cx, cz) => {
    const floor = get().currentFloor;
    const curOff = isStandingLightOffByFloorRule(lightId, floor, get().extinguishedLights);
    const nextState = !curOff;
    const nextLights = { ...get().extinguishedLights, [lightId]: nextState };
    set({ extinguishedLights: nextLights });
    if (nextState) {
      const layout = getChunkLayout(cx, cz, floor);
      if (
        layout.roomLightIds.length > 0 &&
        layout.roomLightIds.every((id) => isStandingLightOffByFloorRule(id, floor, nextLights))
      ) {
        get().triggerDreadSignal(
          'rule_broken',
          `Room (${cx}, ${floor}, ${cz}) fully snuffed`,
          `snuff:${cx}_${floor}_${cz}`
        );
        get().applyWardLoss('room_snuffed');
      }
    } else {
      const warmed = warmWardsOnRelight(get().wards);
      if (warmed.nextWards !== get().wards) {
        set((s) => ({
          wards: warmed.nextWards,
          ...(warmed.wokeWard && s.whisperSubtitles
            ? {
                activeSubtitle: {
                  text: `[${warmed.wokeWard.name} grows warm again]`,
                  expiresAt: directorEngine.sessionTimeSec + 3.0,
                },
              }
            : {}),
        }));
      }
      get().dispatchTaskEvent({ kind: 'light_relit', lightId, cx, cz });
    }
    void upsertWorldState({
      object_id: lightId,
      chunk_x: cx,
      chunk_z: cz,
      kind: 'light',
      state: nextState,
    });
  },

  toggleDrawer: (drawerId, cx, cz) => {
    const nextState = !get().openDrawers[drawerId];
    set((s) => ({
      openDrawers: { ...s.openDrawers, [drawerId]: nextState },
    }));
    get().dispatchTaskEvent({ kind: 'drawer_opened', drawerId, cx, cz, isOpen: nextState });
    void upsertWorldState({
      object_id: drawerId,
      chunk_x: cx,
      chunk_z: cz,
      kind: 'drawer',
      state: nextState,
    });
  },

  openBookModal: (openBook) => {
    dismissBlockedEntities();
    set({
      openBook,
      readingLetter: null,
      placementDraft: null,
      navigatorOpen: false,
      settingsOpen: false,
      ledgerOpen: false,
      activeHaunting: null,
      activeStillReader: null,
    });
    if (openBook.bookKey === FORBIDDEN_BOOK_KEY) {
      get().triggerDreadSignal('rule_broken', 'Forbidden book opened', 'forbidden_book');
    }
    get().triggerInkThingFromBook(openBook.bookKey, openBook.isEdited, 'opened');
    get().dispatchTaskEvent({
      kind: 'book_opened',
      bookKey: openBook.bookKey,
      shelfId: openBook.shelfId,
      cx: openBook.cx,
      cz: openBook.cz,
    });
  },
  closeBook: () => set({ openBook: null }),

  openLetter: (readingLetter) => {
    dismissBlockedEntities();
    set((s) => {
      const nextCount = (s.readLetterCounts[readingLetter.id] ?? 0) + 1;
      const anchorId = readingLetter.meta?.anchorId;
      const nextAnchors =
        anchorId && !s.readAnchorIds.includes(anchorId)
          ? [...s.readAnchorIds, anchorId]
          : s.readAnchorIds;
      return {
        readingLetter,
        readLetterCounts: { ...s.readLetterCounts, [readingLetter.id]: nextCount },
        readAnchorIds: nextAnchors,
        openBook: null,
        placementDraft: null,
        navigatorOpen: false,
        settingsOpen: false,
        ledgerOpen: false,
        activeHaunting: null,
        activeStillReader: null,
      };
    });
    if (readingLetter.meta?.mood === 'eerie' || (readingLetter.meta?.intensity ?? 0) >= 2) {
      get().triggerDreadSignal(
        'eerie_letter',
        `Eerie letter (${readingLetter.meta?.voice ?? 'unknown'})`,
        `letter:${readingLetter.id}`
      );
    }
    get().dispatchTaskEvent({
      kind: 'letter_read',
      letterId: readingLetter.id,
      anchorId: readingLetter.meta?.anchorId,
      cx: readingLetter.chunk_x,
      cz: readingLetter.chunk_z,
      sessionSec: directorEngine.sessionTimeSec,
    });
    emitAnalyticsEvent('first_letter_read', { isAnchor: Boolean(readingLetter.meta?.isAnchor) });
    if (Object.keys(get().readLetterCounts).length <= 1) {
      get().showHintOnce('controls_ledger', 'Press [L] to open your Ledger of Hours', 5.5);
    }
  },
  closeLetter: () => set({ readingLetter: null }),
  startWriting: (placementDraft) => {
    dismissBlockedEntities();
    set({
      placementDraft,
      readingLetter: null,
      openBook: null,
      navigatorOpen: false,
      settingsOpen: false,
      ledgerOpen: false,
      activeHaunting: null,
      activeStillReader: null,
    });
  },
  cancelWriting: () => set({ placementDraft: null }),
  setNavigatorOpen: (navigatorOpen) => {
    if (navigatorOpen) {
      dismissBlockedEntities();
    }
    set({
      navigatorOpen,
      ...(navigatorOpen
        ? {
            readingLetter: null,
            openBook: null,
            placementDraft: null,
            settingsOpen: false,
            ledgerOpen: false,
            activeHaunting: null,
            activeStillReader: null,
          }
        : {}),
    });
  },
  setSettingsOpen: (settingsOpen) => {
    if (settingsOpen) {
      dismissBlockedEntities();
    }
    set({
      settingsOpen,
      ...(settingsOpen
        ? {
            readingLetter: null,
            openBook: null,
            placementDraft: null,
            navigatorOpen: false,
            ledgerOpen: false,
            activeHaunting: null,
            activeStillReader: null,
          }
        : {}),
    });
  },
  setLedgerOpen: (ledgerOpen) => {
    if (ledgerOpen) {
      dismissBlockedEntities();
    }
    set({
      ledgerOpen,
      ...(ledgerOpen
        ? {
            readingLetter: null,
            openBook: null,
            placementDraft: null,
            navigatorOpen: false,
            settingsOpen: false,
            activeHaunting: null,
            activeStillReader: null,
          }
        : {}),
    });
  },
  toggleLedger: () => get().setLedgerOpen(!get().ledgerOpen),
  setLedgerPageIndex: (ledgerPageIndex) => set({ ledgerPageIndex }),
  setHintStrength: (hintStrength) =>
    set((s) => updateAccessFields(s, { hintStrength })),
  addLedgerLine: (thread, line) =>
    set((s) => {
      const next = appendLedgerLineIfMissing(s.ledgerLines, thread, line);
      return next ? { ledgerLines: next } : s;
    }),
  dispatchTaskEvent: (event) => {
    const res = processTaskEvent(get().taskState, event);
    const hasChanges =
      res.nextState !== get().taskState ||
      res.activatedTasks.length > 0 ||
      res.completedTasks.length > 0 ||
      res.ledgerEntries.length > 0;
    if (!hasChanges) return res;

    set((s) => {
      let nextLines = s.ledgerLines;
      if (res.ledgerEntries.length > 0) {
        nextLines = { ...s.ledgerLines };
        for (const entry of res.ledgerEntries) {
          const prev = nextLines[entry.thread] ?? [];
          if (!prev.includes(entry.line)) {
            nextLines[entry.thread] = [...prev, entry.line];
          }
        }
      }

      let nextLights = s.extinguishedLights;
      for (const act of res.activatedTasks) {
        if (act.type === 'relight' && act.params.targetChunk) {
          const [tcx, tcz] = act.params.targetChunk;
          const layout = getChunkLayout(tcx, tcz);
          const count = act.params.targetCount ?? 3;
          const idsToDim = layout.roomLightIds.slice(0, count);
          if (idsToDim.length > 0) {
            nextLights = { ...nextLights };
            for (const lid of idsToDim) {
              nextLights[lid] = true;
            }
          }
        }
      }

      let nextSecrets = s.secretLetters;
      for (const rep of res.spawnedReplies) {
        const replyId = `reply_${rep.taskId}`;
        if (!nextSecrets.some((l) => l.id === replyId)) {
          const layout = getChunkLayout(rep.cx, rep.cz);
          const composed = composeDeterministicLetter(rep.cx, 0, rep.cz, 9, layout.archetype);
          const replyLetter: Letter = {
            id: replyId,
            chunk_x: rep.cx,
            chunk_y: 0,
            chunk_z: rep.cz,
            pos_x: rep.cx * CHUNK_SIZE + 0.6,
            pos_y: 1.45,
            pos_z: rep.cz * CHUNK_SIZE + 0.6,
            rot_x: 0,
            rot_y: 0.4,
            rot_z: 0,
            placement_type: 'floating',
            body: `An answer arrived for you:\n\n${composed.body}`,
            signature: rep.giver,
            created_at: new Date().toISOString(),
            expires_at: null,
            meta: {
              ...composed.meta,
              thread: rep.thread,
              voice: rep.giver as Letter['meta'] extends { voice?: infer V } ? V : never,
              mood: 'warm',
            },
          };
          nextSecrets = [...nextSecrets, replyLetter];
        }
      }

      return {
        taskState: res.nextState,
        ledgerLines: nextLines,
        ...(nextSecrets !== s.secretLetters ? { secretLetters: nextSecrets } : {}),
        ...(nextLights !== s.extinguishedLights ? { extinguishedLights: nextLights } : {}),
        ...(res.spawnedReplies.length > 0 && s.whisperSubtitles
          ? {
              activeSubtitle: {
                text: `[A reply from ${res.spawnedReplies[0].giver} drifts nearby]`,
                expiresAt: directorEngine.sessionTimeSec + 3.6,
              },
            }
          : res.completedTasks.length > 0 && s.whisperSubtitles
            ? {
                activeSubtitle: {
                  text: `[Ledger entered: ${res.completedTasks[0].title}]`,
                  expiresAt: directorEngine.sessionTimeSec + 3.2,
                },
              }
            : {}),
      };
    });

    for (const done of res.completedTasks) {
      emitAnalyticsEvent('first_task_done', { taskType: done.type });
      get().triggerDreadSignal('task_done', `Task done: ${done.title}`, `task:${done.id}`);
      if (done.reward.wardId) {
        const tier: 1 | 2 | 3 =
          done.difficulty === 'ending' ? 3 : done.difficulty === 'long' ? 2 : 1;
        get().grantWard(done.reward.wardId as WardId, tier);
      }
      if (done.id === 'task_return_spectacles') {
        get().unlockSecretLetter(createAddressedToYouLetter(0, 0));
        get().showHintOnce(
          'first_ward_granted',
          "Elara's Ward glows around your flame · Letter left nearby · Check Ledger [L]",
          6.5
        );
      }
    }
    return res;
  },
  grantWard: (wardId, tier) => {
    const res = grantWard(get().wards, wardId, tier, get().currentFloor);
    if (!res.granted) return null;
    emitAnalyticsEvent('first_blessing', { wardTier: res.granted.tier });
    set((s) => ({
      wards: res.nextWards,
      wardPulseCount: res.pulsed ? s.wardPulseCount + 1 : s.wardPulseCount,
    }));
    return res.granted;
  },
  tickWardWarmth: (dt) => {
    const res = tickWardWarmth(get().wards, dt);
    if (res.changed) {
      set({ wards: res.nextWards });
    }
  },
  applyWardLoss: (trigger) => {
    const res = applyWardLossRule(get().wards, trigger);
    if (res.lostWards.length > 0) {
      set((s) => ({
        wards: res.nextWards,
        ...(s.whisperSubtitles
          ? {
              activeSubtitle: {
                text: `[${res.lostWards[0].name} fractures and fades]`,
                expiresAt: directorEngine.sessionTimeSec + 3.2,
              },
            }
          : {}),
      }));
    }
  },
  warmWardsGiftCandle: (seconds = 90) => {
    set((s) => ({ wards: addGiftCandleWarmth(s.wards, seconds) }));
  },
  resolveContact: (scare) => {
    const res = resolveContact(get().wards, scare);
    set({ wards: res.nextWards });
    get().forceDirectorState('Relief');
    return res;
  },
  showHintOnce: (key, text, durationSec = 5.5) => {
    const s = get();
    if (s.shownHints[key]) return;
    set({
      shownHints: { ...s.shownHints, [key]: true },
      activeHintToast: {
        text,
        expiresAt: directorEngine.sessionTimeSec + durationSec,
      },
    });
  },
  inspectPlaque: (plaqueId) => {
    if (plaqueId !== FIRST_FORK_PLAQUE.id) return;
    const s = get();
    s.addLedgerLine(FIRST_FORK_PLAQUE.thread, FIRST_FORK_PLAQUE.ledgerLine);
    set((cur) => ({
      activeHintToast: {
        text: 'Stair Fork: Brass steps climb to Act I · Cold iron drops to Act II (recorded in Ledger [L])',
        expiresAt: directorEngine.sessionTimeSec + 6.0,
      },
      shownHints: { ...cur.shownHints, first_stair_fork: true },
      ...(cur.whisperSubtitles
        ? {
            activeSubtitle: {
              text: FIRST_FORK_PLAQUE.subtitle,
              expiresAt: directorEngine.sessionTimeSec + 4.0,
            },
          }
        : {}),
    }));
  },
  tickActiveTasks: (dt, cx, cz) => {
    const s = get();
    if (!needsTaskTick(s.taskState)) return;
    get().dispatchTaskEvent({
      kind: 'vigil_tick',
      dt,
      sessionSec: directorEngine.sessionTimeSec,
      seated: Boolean(s.seatedChair),
      candleLit: s.candleLit,
      cx,
      cz,
    });
  },
  notifyLetterWritten: (body, cx, cz) => {
    emitAnalyticsEvent('letter_written');
    get().dispatchTaskEvent({
      kind: 'letter_answered',
      body,
      cx,
      cz,
      sessionSec: directorEngine.sessionTimeSec,
    });
  },
  setPointerLocked: (isPointerLocked) => {
    if (isPointerLocked) {
      const s = get();
      markAnalyticsSessionStart({
        qualityPreset: s.qualityPreset,
        scareIntensity: s.scareIntensity,
      });
    }
    set({ isPointerLocked });
  },
  setAnalyticsOptIn: (enabled) => {
    setAnalyticsEnabled(enabled);
    if (enabled) {
      const s = get();
      markAnalyticsSessionStart({
        qualityPreset: s.qualityPreset,
        scareIntensity: s.scareIntensity,
      });
    }
    set({ analyticsEnabled: enabled });
  },
  toggleDebugOverlay: () => set((s) => ({ debugOverlayOpen: !s.debugOverlayOpen })),

  setScareIntensity: (scareIntensity) => {
    setDirectorKnobs(directorEngine, getKnobsForScareIntensity(scareIntensity));
    set((s) => ({
      ...updateAccessFields(s, { scareIntensity }),
      dread: round2(directorEngine.dread),
      directorState: directorEngine.state,
      directorTokens: directorEngine.tokens,
      activeHaunting: directorEngine.activeHaunting,
      activeStillReader: directorEngine.activeStillReader,
      hellActive: directorEngine.hellActive,
      directorHushActive: directorEngine.prePeakHushActive || directorEngine.state === 'Peak',
      directorAmbienceDuck: directorEngine.ambienceDuckTarget,
      directorEvents: [...directorEngine.events],
    }));
  },
  setPhotosensitivityMode: (photosensitivityMode) =>
    set((s) => updateAccessFields(s, { photosensitivityMode })),
  setReduceHeadBob: (reduceHeadBob) =>
    set((s) => updateAccessFields(s, { reduceHeadBob })),
  setWhisperSubtitles: (whisperSubtitles) =>
    set((s) => ({
      ...updateAccessFields(s, { whisperSubtitles }),
      ...(whisperSubtitles ? {} : { activeSubtitle: null }),
    })),
  setQualityPreset: (qualityPreset) =>
    set((s) => updateAccessFields(s, { qualityPreset })),
  setFov: (fov) =>
    set((s) => {
      const clamped = clampFov(fov);
      const next: ExtendedUxPreferences = {
        fov: clamped,
        mouseSensitivity: s.mouseSensitivity,
        monoAudio: s.monoAudio,
        adaptiveResolution: s.adaptiveResolution,
        keybinds: s.keybinds,
      };
      saveExtendedUxPreferences(next);
      return { fov: clamped };
    }),
  setMouseSensitivity: (sens) =>
    set((s) => {
      const clamped = clampSensitivity(sens);
      const next: ExtendedUxPreferences = {
        fov: s.fov,
        mouseSensitivity: clamped,
        monoAudio: s.monoAudio,
        adaptiveResolution: s.adaptiveResolution,
        keybinds: s.keybinds,
      };
      saveExtendedUxPreferences(next);
      return { mouseSensitivity: clamped };
    }),
  setMonoAudioEnabled: (mono) =>
    set((s) => {
      setMonoAudio(mono);
      const next: ExtendedUxPreferences = {
        fov: s.fov,
        mouseSensitivity: s.mouseSensitivity,
        monoAudio: mono,
        adaptiveResolution: s.adaptiveResolution,
        keybinds: s.keybinds,
      };
      saveExtendedUxPreferences(next);
      return { monoAudio: mono };
    }),
  setAdaptiveResolution: (enabled) =>
    set((s) => {
      const next: ExtendedUxPreferences = {
        fov: s.fov,
        mouseSensitivity: s.mouseSensitivity,
        monoAudio: s.monoAudio,
        adaptiveResolution: enabled,
        keybinds: s.keybinds,
      };
      saveExtendedUxPreferences(next);
      return { adaptiveResolution: enabled };
    }),
  rebindControl: (action, code) =>
    set((s) => {
      const keybinds = rebindKeyAction(s.keybinds, action, code);
      saveExtendedUxPreferences({
        fov: s.fov,
        mouseSensitivity: s.mouseSensitivity,
        monoAudio: s.monoAudio,
        adaptiveResolution: s.adaptiveResolution,
        keybinds,
      });
      return { keybinds };
    }),
  resetKeybinds: () =>
    set((s) => {
      const keybinds = { ...DEFAULT_KEYBINDS };
      saveExtendedUxPreferences({
        fov: s.fov,
        mouseSensitivity: s.mouseSensitivity,
        monoAudio: s.monoAudio,
        adaptiveResolution: s.adaptiveResolution,
        keybinds,
      });
      return { keybinds };
    }),
  clearSubtitle: () => set({ activeSubtitle: null }),

  setMasterVolume: (volume) => set((s) => updateAudioFields(s, { masterVolume: volume })),
  setSfxVolume: (volume) => set((s) => updateAudioFields(s, { sfxVolume: volume })),
  setAmbienceVolume: (volume) => set((s) => updateAudioFields(s, { ambienceVolume: volume })),
  setAudioMuted: (audioMuted) => set((s) => updateAudioFields(s, { audioMuted })),
  toggleAudioMuted: () => set((s) => updateAudioFields(s, { audioMuted: !s.audioMuted })),
  hydratePlayerProgress: async () => {
    const local = loadLocalProgress();
    const userId = await ensureAnonymousUserId();
    const remote = userId ? await loadRemoteProgress(userId) : null;
    const cur = get();
    const currentSnapshot = createProgressSnapshot({
      readAnchorIds: cur.readAnchorIds,
      readLetterCounts: cur.readLetterCounts,
      ledgerLines: cur.ledgerLines,
      taskState: cur.taskState,
      wards: cur.wards,
      shownHints: cur.shownHints,
      secretLetters: cur.secretLetters,
    });
    const hasCurrentData =
      cur.readAnchorIds.length > 0 ||
      Object.keys(cur.readLetterCounts).length > 0 ||
      Object.keys(cur.ledgerLines).length > 0 ||
      cur.wards.length > 0 ||
      cur.taskState.completedIds.length > 0;
    const merged = mergeProgressSnapshots(hasCurrentData ? currentSnapshot : local, remote);
    if (merged) {
      saveLocalProgress(merged);
      set({
        readAnchorIds: merged.readAnchorIds,
        readLetterCounts: merged.readLetterCounts,
        ledgerLines: merged.ledgerLines,
        taskState: merged.taskState,
        wards: merged.wards,
        shownHints: merged.shownHints,
        secretLetters: merged.secretLetters,
        progressHydrated: true,
        progressUserId: userId,
      });
      if (userId) {
        await saveRemoteProgress(userId, merged);
      }
      return;
    }
    set({ progressHydrated: true, progressUserId: userId });
  },
}));

let remoteSaveTimer: ReturnType<typeof setTimeout> | null = null;
let lastLocalWarmthPersistMs = 0;

useVeyluneStore.subscribe((state, prev) => {
  const coreChanged =
    state.readAnchorIds !== prev.readAnchorIds ||
    state.readLetterCounts !== prev.readLetterCounts ||
    state.ledgerLines !== prev.ledgerLines ||
    state.taskState !== prev.taskState ||
    state.shownHints !== prev.shownHints ||
    state.secretLetters !== prev.secretLetters ||
    state.wards.length !== prev.wards.length;

  const wardsChanged = state.wards !== prev.wards;
  const now = Date.now();
  if (!coreChanged && (!wardsChanged || now - lastLocalWarmthPersistMs < 10_000)) {
    return;
  }
  lastLocalWarmthPersistMs = now;

  const snapshot = createProgressSnapshot({
    readAnchorIds: state.readAnchorIds,
    readLetterCounts: state.readLetterCounts,
    ledgerLines: state.ledgerLines,
    taskState: state.taskState,
    wards: state.wards,
    shownHints: state.shownHints,
    secretLetters: state.secretLetters,
  });
  saveLocalProgress(snapshot);

  if (state.progressUserId && typeof window !== 'undefined') {
    if (remoteSaveTimer) clearTimeout(remoteSaveTimer);
    const uid = state.progressUserId;
    remoteSaveTimer = setTimeout(() => {
      remoteSaveTimer = null;
      void saveRemoteProgress(uid, snapshot);
    }, 800);
  }
});
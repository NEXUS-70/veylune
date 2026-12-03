import type { DirectorCue, DirectorCueKind } from '../lib/dreadDirector';
import type { RoomArchetype } from '../lib/world';
import { createBreathController, type BreathPhase } from './breath';
import { createCandleDroneController } from './candleDrone';
import { createDirectorEventsController } from './directorEvents';
import {
  computeFireDistanceAttenuation,
  createFireAudioController,
} from './fireAudio';
import {
  createFootstepController,
  type FootstepGait,
  type FootstepSurface,
} from './footsteps';
import {
  ARCHETYPE_TO_ROOM_TONE,
  createRoomToneController,
  getRoomToneForArchetype,
  type RoomToneType,
} from './roomTone';

export {
  ARCHETYPE_TO_ROOM_TONE,
  computeFireDistanceAttenuation,
  getRoomToneForArchetype,
  type BreathPhase,
  type FootstepGait,
  type FootstepSurface,
  type RoomToneType,
};

export type AudioBus = 'master' | 'sfx' | 'ambience' | 'whisper';

export interface AudioVolumeSettings {
  masterVolume: number;
  sfxVolume: number;
  ambienceVolume: number;
  muted: boolean;
}

export interface HrtfPannerOptions {
  distanceModel?: DistanceModelType;
  refDistance?: number;
  maxDistance?: number;
  rolloffFactor?: number;
  coneInnerAngle?: number;
  coneOuterAngle?: number;
  coneOuterGain?: number;
}

export interface VoiceHandle {
  id: number;
  bus: Exclude<AudioBus, 'master'>;
  startedAt: number;
  release: () => void;
}

export interface SpatialTestToneOptions {
  /** World-space [x, y, z]. If omitted, places the tone relative to the current listener. */
  position?: [number, number, number];
  /** Lateral offset in meters when using listener-relative placement (negative = left, positive = right). */
  sideOffset?: number;
  /** Forward offset in meters when using listener-relative placement. */
  forwardOffset?: number;
  frequency?: number;
  duration?: number;
  gain?: number;
  bus?: Exclude<AudioBus, 'master'>;
}

export interface AudioDebugState {
  initialized: boolean;
  contextState: AudioContextState | 'uninitialized';
  sampleRate: number;
  activeVoices: number;
  maxVoices: number;
  lastToneSide: 'left' | 'right' | 'world' | null;
  roomTone: RoomToneType;
  roomArchetype: RoomArchetype;
  roomToneActive: boolean;
  roomToneCrossfading: boolean;
  candleLit: boolean;
  candleDroneActive: boolean;
  lastFootstepSurface: FootstepSurface | null;
  lastFootstepGait: FootstepGait | null;
  footstepCount: number;
  breathActive: boolean;
  breathCount: number;
  directorSfxCount: number;
  lastDirectorCue: DirectorCueKind | null;
  ambienceDuck: number;
  fireAudioActive: boolean;
  monoAudio: boolean;
}

export const MAX_AUDIO_VOICES = 16;

interface ActiveVoiceRecord {
  id: number;
  bus: Exclude<AudioBus, 'master'>;
  startedAt: number;
  stop: () => void;
}

interface EngineNodes {
  ctx: AudioContext;
  masterGain: GainNode;
  sfxGain: GainNode;
  ambienceGain: GainNode;
  ambienceDuckGain: GainNode;
  whisperGain: GainNode;
}

let engine: EngineNodes | null = null;
let nextVoiceId = 1;
const activeVoices: ActiveVoiceRecord[] = [];
let gestureListenersAttached = false;
let lastToneSide: AudioDebugState['lastToneSide'] = null;
let currentAmbienceDuck = 1;
let currentMonoAudio = false;

let currentSettings: AudioVolumeSettings = {
  masterVolume: 0.85,
  sfxVolume: 0.9,
  ambienceVolume: 0.75,
  muted: false,
};

// Cached listener orientation for relative test-tone placement (zero runtime GC).
let listenerPosX = 0;
let listenerPosY = 1.68;
let listenerPosZ = 4.4;
let listenerFwdX = 0;
let listenerFwdY = 0;
let listenerFwdZ = -1;
let listenerUpX = 0;
let listenerUpY = 1;
let listenerUpZ = 0;

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

function getAudioContextConstructor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

function applyVolumesToNodes(nodes: EngineNodes, settings: AudioVolumeSettings): void {
  const now = nodes.ctx.currentTime;
  const master = settings.muted ? 0 : clamp01(settings.masterVolume);
  const sfx = clamp01(settings.sfxVolume);
  const ambience = clamp01(settings.ambienceVolume);

  nodes.masterGain.gain.setTargetAtTime(master, now, 0.02);
  nodes.sfxGain.gain.setTargetAtTime(sfx, now, 0.02);
  nodes.ambienceGain.gain.setTargetAtTime(ambience, now, 0.02);
  // Whisper/subtitle channel scales with sfx volume until dedicated accessibility sliders arrive.
  nodes.whisperGain.gain.setTargetAtTime(sfx, now, 0.02);
  nodes.masterGain.channelCountMode = 'explicit';
  nodes.masterGain.channelInterpretation = 'speakers';
  nodes.masterGain.channelCount = currentMonoAudio ? 1 : 2;
}

function writeListenerState(nodes: EngineNodes): void {
  const listener = nodes.ctx.listener;
  const now = nodes.ctx.currentTime;

  if (typeof listener.positionX !== 'undefined') {
    listener.positionX.setValueAtTime(listenerPosX, now);
    listener.positionY.setValueAtTime(listenerPosY, now);
    listener.positionZ.setValueAtTime(listenerPosZ, now);
    listener.forwardX.setValueAtTime(listenerFwdX, now);
    listener.forwardY.setValueAtTime(listenerFwdY, now);
    listener.forwardZ.setValueAtTime(listenerFwdZ, now);
    listener.upX.setValueAtTime(listenerUpX, now);
    listener.upY.setValueAtTime(listenerUpY, now);
    listener.upZ.setValueAtTime(listenerUpZ, now);
  } else {
    listener.setPosition(listenerPosX, listenerPosY, listenerPosZ);
    listener.setOrientation(
      listenerFwdX,
      listenerFwdY,
      listenerFwdZ,
      listenerUpX,
      listenerUpY,
      listenerUpZ
    );
  }
}

const roomToneController = createRoomToneController({
  getContext: () => engine?.ctx ?? null,
  getAmbienceBus: () => engine?.ambienceGain ?? null,
  allocateVoice: (bus, stop) => allocateVoice(bus, stop),
});

const candleDroneController = createCandleDroneController({
  getContext: () => engine?.ctx ?? null,
  getAmbienceBus: () => engine?.ambienceGain ?? null,
  allocateVoice: (bus, stop) => allocateVoice(bus, stop),
});

const footstepController = createFootstepController({
  getContext: () => engine?.ctx ?? null,
  getSfxBus: () => engine?.sfxGain ?? null,
  allocateVoice: (bus, stop) => allocateVoice(bus, stop),
});

const breathController = createBreathController({
  getContext: () => engine?.ctx ?? null,
  getSfxBus: () => engine?.sfxGain ?? null,
  allocateVoice: (bus, stop) => allocateVoice(bus, stop),
});

const directorEventsController = createDirectorEventsController({
  getContext: () => engine?.ctx ?? null,
  getSfxBus: () => engine?.sfxGain ?? null,
  allocateVoice: (bus, stop) => allocateVoice(bus, stop),
  createHrtfPanner: (ctx, x, y, z, options) => createHrtfPanner(ctx, x, y, z, options),
});

const fireAudioController = createFireAudioController({
  getContext: () => engine?.ctx ?? null,
  getAmbienceBus: () => engine?.ambienceGain ?? null,
  allocateVoice: (bus, stop) => allocateVoice(bus, stop),
});

function registerWindowDebugBridge(): void {
  if (typeof window === 'undefined') return;
  const w = window as unknown as {
    __veyluneAudio?: {
      getState: typeof getAudioDebugState;
      unlock: typeof unlockAudioOnGesture;
      playTestTone: typeof playSpatialTestTone;
      setRoomTone: typeof setRoomToneForArchetype;
      playFootstep: typeof playFootstep;
      playHardLanding: typeof playHardLanding;
      playBreath: typeof playBreath;
      playDirectorCue: typeof playDirectorCue;
      setCandleDroneLit: typeof setCandleDroneLit;
      setAmbienceDuck: typeof setAmbienceDuck;
    };
  };
  w.__veyluneAudio = {
    getState: getAudioDebugState,
    unlock: unlockAudioOnGesture,
    playTestTone: playSpatialTestTone,
    setRoomTone: setRoomToneForArchetype,
    playFootstep,
    playHardLanding,
    playBreath,
    playDirectorCue,
    setCandleDroneLit,
    setAmbienceDuck,
  };
}

/**
 * Creates or resumes the Web Audio graph. Call ONLY from a user gesture handler
 * (pointerdown, keydown, click) so browsers allow playback without console warnings.
 */
export function unlockAudioOnGesture(): AudioContext | null {
  const Ctor = getAudioContextConstructor();
  if (!Ctor) return null;

  if (!engine) {
    const ctx = new Ctor();
    const masterGain = ctx.createGain();
    const sfxGain = ctx.createGain();
    const ambienceGain = ctx.createGain();
    const ambienceDuckGain = ctx.createGain();
    const whisperGain = ctx.createGain();

    ambienceDuckGain.gain.setValueAtTime(currentAmbienceDuck, ctx.currentTime);
    sfxGain.connect(masterGain);
    ambienceGain.connect(ambienceDuckGain);
    ambienceDuckGain.connect(masterGain);
    whisperGain.connect(masterGain);
    masterGain.connect(ctx.destination);

    engine = { ctx, masterGain, sfxGain, ambienceGain, ambienceDuckGain, whisperGain };
    applyVolumesToNodes(engine, currentSettings);
    writeListenerState(engine);
    registerWindowDebugBridge();
  }

  if (engine.ctx.state === 'suspended') {
    void engine.ctx.resume().catch(() => {});
  }

  roomToneController.ensureStarted();
  candleDroneController.ensureSynced();
  fireAudioController.ensureSynced();

  return engine.ctx;
}

/** Updates spatial 3D fire crackle/roar source with inverse-distance falloff. */
export function setFireAudioSource(
  active: boolean,
  x = 0,
  y = 0,
  z = 0,
  intensity = 1
): void {
  fireAudioController.setSource(active, x, y, z, intensity);
}

/** Updates and smoothly cross-fades the procedural room tone for the current room archetype. */
export function setRoomToneForArchetype(archetype: RoomArchetype): RoomToneType {
  return roomToneController.setArchetype(archetype);
}

/** Plays a synthesized surface footstep on the SFX bus under the 16-voice cap. */
export function playFootstep(surface: FootstepSurface, gait: FootstepGait = 'walk'): boolean {
  return footstepController.play(surface, gait);
}

/** Plays a heavy landing thud on the SFX bus under the 16-voice cap. */
export function playHardLanding(surface: FootstepSurface): boolean {
  return footstepController.play(surface, 'land');
}

/** Plays a paced heavy breath sound on the SFX bus when exhausted/recovering. */
export function playBreath(intensity: number, phase: BreathPhase = 'exhale'): boolean {
  return breathController.play(intensity, phase);
}

/** Plays a spatialized Dread Director cue on the SFX bus under the 16-voice cap. */
export function playDirectorCue(cue: DirectorCue): boolean {
  if (cue.kind === 'tier2_fakeout') {
    roomToneController.pulseDuck(0.25, 1.0, 1.1);
  } else if (cue.kind === 'tier4_ward_saved') {
    roomToneController.pulseDuck(0.35, 0.25, 0.85);
  } else if (cue.kind === 'hell_tomas' && (cue.beatIndex ?? 0) === 0) {
    roomToneController.pulseDuck(0.25, 0.4, 2.2);
  }
  return directorEventsController.play(cue);
}

/** Smoothly ducks or restores the ambience bus (and room tone) for pre-Peak silence and Relief recovery. */
export function setAmbienceDuck(target: number, rampSec = 0.45): void {
  const clamped = clamp01(target);
  currentAmbienceDuck = clamped;
  roomToneController.setDuck(clamped, rampSec);
  if (!engine) return;
  const now = engine.ctx.currentTime;
  const param = engine.ambienceDuckGain.gain;
  const dur = Math.max(0.04, rampSec);
  param.cancelScheduledValues(now);
  param.setValueAtTime(param.value, now);
  param.linearRampToValueAtTime(clamped, now + dur);
}

/** Starts or smoothly stops the quiet candle drone when the player's candle toggles. */
export function setCandleDroneLit(lit: boolean): boolean {
  return candleDroneController.setLit(lit);
}

/**
 * Attaches one-time document/window gesture listeners to start the AudioContext
 * on the player's first interaction without throwing or warning on initial load.
 */
export function attachAudioGestureListeners(): () => void {
  if (typeof window === 'undefined') return () => {};
  registerWindowDebugBridge();

  if (gestureListenersAttached) return () => {};
  gestureListenersAttached = true;

  const onFirstGesture = () => {
    const ctx = unlockAudioOnGesture();
    if (ctx && ctx.state === 'running') {
      cleanup();
    }
  };

  const cleanup = () => {
    window.removeEventListener('pointerdown', onFirstGesture, true);
    window.removeEventListener('keydown', onFirstGesture, true);
    window.removeEventListener('click', onFirstGesture, true);
    gestureListenersAttached = false;
  };

  window.addEventListener('pointerdown', onFirstGesture, { capture: true, passive: true });
  window.addEventListener('keydown', onFirstGesture, { capture: true, passive: true });
  window.addEventListener('click', onFirstGesture, { capture: true, passive: true });

  return cleanup;
}

/** Syncs volume sliders and mute state from the Zustand store to the GainNode buses. */
export function setAudioVolumes(next: Partial<AudioVolumeSettings>): void {
  currentSettings = {
    masterVolume: next.masterVolume !== undefined ? clamp01(next.masterVolume) : currentSettings.masterVolume,
    sfxVolume: next.sfxVolume !== undefined ? clamp01(next.sfxVolume) : currentSettings.sfxVolume,
    ambienceVolume:
      next.ambienceVolume !== undefined ? clamp01(next.ambienceVolume) : currentSettings.ambienceVolume,
    muted: next.muted !== undefined ? Boolean(next.muted) : currentSettings.muted,
  };

  if (engine) {
    applyVolumesToNodes(engine, currentSettings);
  }
}

/** Toggle mono downmix on the master bus for single-earphone accessibility. */
export function setMonoAudio(mono: boolean): void {
  currentMonoAudio = Boolean(mono);
  if (engine) {
    engine.masterGain.channelCountMode = 'explicit';
    engine.masterGain.channelInterpretation = 'speakers';
    engine.masterGain.channelCount = currentMonoAudio ? 1 : 2;
  }
}

export function getAudioContext(): AudioContext | null {
  return engine?.ctx ?? null;
}

export function getBusNode(bus: AudioBus): GainNode | null {
  if (!engine) return null;
  switch (bus) {
    case 'master':
      return engine.masterGain;
    case 'sfx':
      return engine.sfxGain;
    case 'ambience':
      return engine.ambienceGain;
    case 'whisper':
      return engine.whisperGain;
  }
}

/**
 * Registers an active voice under the strict 16-voice cap.
 * When >= 16 voices are active, evicts the oldest non-ambience voice first
 * (or the oldest voice overall) before admitting the new voice.
 */
export function allocateVoice(
  bus: Exclude<AudioBus, 'master'>,
  stop: () => void
): VoiceHandle {
  while (activeVoices.length >= MAX_AUDIO_VOICES) {
    let evictIdx = activeVoices.findIndex((v) => v.bus !== 'ambience');
    if (evictIdx === -1) evictIdx = 0;
    const [evicted] = activeVoices.splice(evictIdx, 1);
    if (evicted) {
      try {
        evicted.stop();
      } catch {
        // Ignore nodes already stopped/disconnected.
      }
    }
  }

  const id = nextVoiceId++;
  const startedAt = engine?.ctx.currentTime ?? 0;
  let released = false;

  const release = () => {
    if (released) return;
    released = true;
    const idx = activeVoices.findIndex((v) => v.id === id);
    if (idx !== -1) {
      activeVoices.splice(idx, 1);
    }
  };

  activeVoices.push({
    id,
    bus,
    startedAt,
    stop: () => {
      release();
      stop();
    },
  });

  return { id, bus, startedAt, release };
}

/** Creates an HRTF-spatialized PannerNode positioned in 3D world space. */
export function createHrtfPanner(
  ctx: AudioContext,
  x: number,
  y: number,
  z: number,
  options?: HrtfPannerOptions
): PannerNode {
  const panner = ctx.createPanner();
  panner.panningModel = 'HRTF';
  panner.distanceModel = options?.distanceModel ?? 'inverse';
  panner.refDistance = options?.refDistance ?? 1.2;
  panner.maxDistance = options?.maxDistance ?? 28;
  panner.rolloffFactor = options?.rolloffFactor ?? 1.35;
  panner.coneInnerAngle = options?.coneInnerAngle ?? 360;
  panner.coneOuterAngle = options?.coneOuterAngle ?? 360;
  panner.coneOuterGain = options?.coneOuterGain ?? 0;

  if (typeof panner.positionX !== 'undefined') {
    const now = ctx.currentTime;
    panner.positionX.setValueAtTime(x, now);
    panner.positionY.setValueAtTime(y, now);
    panner.positionZ.setValueAtTime(z, now);
  } else {
    panner.setPosition(x, y, z);
  }

  return panner;
}

/**
 * Updates Web Audio listener position and orientation using primitive floats
 * so per-frame camera syncing allocates zero objects.
 */
export function updateAudioListener(
  px: number,
  py: number,
  pz: number,
  fx: number,
  fy: number,
  fz: number,
  ux: number,
  uy: number,
  uz: number
): void {
  listenerPosX = px;
  listenerPosY = py;
  listenerPosZ = pz;
  listenerFwdX = fx;
  listenerFwdY = fy;
  listenerFwdZ = fz;
  listenerUpX = ux;
  listenerUpY = uy;
  listenerUpZ = uz;

  if (engine) {
    writeListenerState(engine);
  }
}

/**
 * Plays a short, enveloped HRTF-spatialized tone for verifying the audio graph,
 * bus routing, voice cap, and stereo/headphone spatialization.
 */
export function playSpatialTestTone(options?: SpatialTestToneOptions): boolean {
  const ctx = unlockAudioOnGesture();
  if (!ctx || !engine) return false;

  const bus = options?.bus ?? 'sfx';
  const targetBus = getBusNode(bus);
  if (!targetBus) return false;

  let tx: number;
  let ty: number;
  let tz: number;

  if (options?.position) {
    [tx, ty, tz] = options.position;
    lastToneSide = 'world';
  } else {
    const sideOffset = options?.sideOffset ?? 2.4;
    const forwardOffset = options?.forwardOffset ?? 1.4;
    // Right vector = cross(forward, up)
    const rx = listenerFwdY * listenerUpZ - listenerFwdZ * listenerUpY;
    const ry = listenerFwdZ * listenerUpX - listenerFwdX * listenerUpZ;
    const rz = listenerFwdX * listenerUpY - listenerFwdY * listenerUpX;
    const rLen = Math.hypot(rx, ry, rz) || 1;

    tx = listenerPosX + (rx / rLen) * sideOffset + listenerFwdX * forwardOffset;
    ty = listenerPosY + (ry / rLen) * sideOffset + listenerFwdY * forwardOffset;
    tz = listenerPosZ + (rz / rLen) * sideOffset + listenerFwdZ * forwardOffset;
    lastToneSide = sideOffset < 0 ? 'left' : 'right';
  }

  const duration = Math.max(0.12, Math.min(2.5, options?.duration ?? 0.55));
  const freq = options?.frequency ?? (lastToneSide === 'left' ? 392 : 493.88);
  const peakGain = clamp01(options?.gain ?? 0.24);

  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const harmonic = ctx.createOscillator();
  const env = ctx.createGain();
  const panner = createHrtfPanner(ctx, tx, ty, tz, {
    refDistance: 1.0,
    maxDistance: 24,
    rolloffFactor: 1.2,
  });

  osc.type = 'sine';
  osc.frequency.setValueAtTime(freq, now);
  harmonic.type = 'triangle';
  harmonic.frequency.setValueAtTime(freq * 1.5, now);

  const harmonicGain = ctx.createGain();
  harmonicGain.gain.setValueAtTime(0.18, now);

  env.gain.setValueAtTime(0.0001, now);
  env.gain.exponentialRampToValueAtTime(Math.max(0.001, peakGain), now + 0.025);
  env.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(env);
  harmonic.connect(harmonicGain);
  harmonicGain.connect(env);
  env.connect(panner);
  panner.connect(targetBus);

  let stopped = false;
  const cleanupNodes = () => {
    if (stopped) return;
    stopped = true;
    try {
      osc.stop();
      harmonic.stop();
    } catch {
      // Already stopped.
    }
    osc.disconnect();
    harmonic.disconnect();
    harmonicGain.disconnect();
    env.disconnect();
    panner.disconnect();
  };

  const voice = allocateVoice(bus, cleanupNodes);
  osc.onended = () => {
    voice.release();
    cleanupNodes();
  };

  osc.start(now);
  harmonic.start(now);
  osc.stop(now + duration + 0.02);
  harmonic.stop(now + duration + 0.02);

  return true;
}

export function getAudioDebugState(): AudioDebugState {
  const roomState = roomToneController.getState();
  const candleState = candleDroneController.getState();
  const footState = footstepController.getState();
  const breathState = breathController.getState();
  const directorEventsState = directorEventsController.getState();
  const fireState = fireAudioController.getState();
  return {
    initialized: engine !== null,
    contextState: engine ? engine.ctx.state : 'uninitialized',
    sampleRate: engine ? engine.ctx.sampleRate : 0,
    activeVoices: activeVoices.length,
    maxVoices: MAX_AUDIO_VOICES,
    lastToneSide,
    roomTone: roomState.roomTone,
    roomArchetype: roomState.roomArchetype,
    roomToneActive: roomState.roomToneActive,
    roomToneCrossfading: roomState.roomToneCrossfading,
    candleLit: candleState.candleLit,
    candleDroneActive: candleState.candleDroneActive,
    lastFootstepSurface: footState.lastSurface,
    lastFootstepGait: footState.lastGait,
    footstepCount: footState.stepCount,
    breathActive: breathState.active,
    breathCount: breathState.breathCount,
    directorSfxCount: directorEventsState.eventCount,
    lastDirectorCue: directorEventsState.lastCueKind,
    ambienceDuck: currentAmbienceDuck,
    fireAudioActive: fireState.fireAudioActive,
    monoAudio: currentMonoAudio,
  };
}

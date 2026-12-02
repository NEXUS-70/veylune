import type { RoomArchetype } from '../lib/world';

export type RoomToneType = 'nave' | 'gallery' | 'stacks' | 'study';

export const ROOM_TONE_CROSSFADE_SEC = 2.0;
const NOISE_BUFFER_SECONDS = 10;
const LOOP_CROSSFADE_SECONDS = 0.5;

/** Maps every RoomArchetype in world.ts to one of the four procedural room tone presets. */
export const ARCHETYPE_TO_ROOM_TONE: Record<RoomArchetype, RoomToneType> = {
  grand_nave: 'nave',
  whisper_gallery: 'gallery',
  rotunda_parlor: 'gallery',
  labyrinth_stacks: 'stacks',
  twilight_study: 'study',
};

export function getRoomToneForArchetype(archetype: RoomArchetype): RoomToneType {
  return ARCHETYPE_TO_ROOM_TONE[archetype];
}

export interface RoomTonePreset {
  primaryType: BiquadFilterType;
  primaryFreq: number;
  primaryQ: number;
  primaryGain: number;
  secondaryType: BiquadFilterType;
  secondaryFreq: number;
  secondaryQ: number;
  secondaryGain: number;
  lfoRateHz: number;
  lfoDepthHz: number;
  level: number;
}

export const ROOM_TONE_PRESETS: Record<RoomToneType, RoomTonePreset> = {
  nave: {
    primaryType: 'bandpass',
    primaryFreq: 105,
    primaryQ: 1.6,
    primaryGain: 1.0,
    secondaryType: 'lowpass',
    secondaryFreq: 230,
    secondaryQ: 0.7,
    secondaryGain: 0.42,
    lfoRateHz: 0.065,
    lfoDepthHz: 18,
    level: 0.2,
  },
  gallery: {
    primaryType: 'bandpass',
    primaryFreq: 285,
    primaryQ: 2.8,
    primaryGain: 0.9,
    secondaryType: 'bandpass',
    secondaryFreq: 940,
    secondaryQ: 4.2,
    secondaryGain: 0.26,
    lfoRateHz: 0.105,
    lfoDepthHz: 34,
    level: 0.16,
  },
  stacks: {
    primaryType: 'bandpass',
    primaryFreq: 170,
    primaryQ: 2.1,
    primaryGain: 0.95,
    secondaryType: 'bandpass',
    secondaryFreq: 1320,
    secondaryQ: 1.8,
    secondaryGain: 0.14,
    lfoRateHz: 0.085,
    lfoDepthHz: 22,
    level: 0.17,
  },
  study: {
    primaryType: 'lowpass',
    primaryFreq: 190,
    primaryQ: 1.15,
    primaryGain: 0.8,
    secondaryType: 'bandpass',
    secondaryFreq: 128,
    secondaryQ: 3.3,
    secondaryGain: 0.55,
    lfoRateHz: 0.052,
    lfoDepthHz: 16,
    level: 0.18,
  },
};

export interface RoomToneVoiceHandle {
  release: () => void;
}

export interface RoomToneHost {
  getContext: () => AudioContext | null;
  getAmbienceBus: () => GainNode | null;
  allocateVoice: (bus: 'ambience', stop: () => void) => RoomToneVoiceHandle;
}

export interface RoomToneStateSnapshot {
  roomTone: RoomToneType;
  roomArchetype: RoomArchetype;
  roomToneActive: boolean;
  roomToneCrossfading: boolean;
  roomToneDuck: number;
}

interface RoomToneLayer {
  tone: RoomToneType;
  layerGain: GainNode;
  targetLevel: number;
  stopped: boolean;
  cleanupTimer: number | null;
  stopNow: () => void;
}

function createMulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generates a 10-second stereo pink-weighted noise buffer once per AudioContext,
 * cross-faded across the wrap boundary so looping produces zero clicks.
 */
function createSeamlessPinkNoiseBuffer(ctx: AudioContext): AudioBuffer {
  const sampleRate = ctx.sampleRate || 44100;
  const length = Math.max(1024, Math.floor(sampleRate * NOISE_BUFFER_SECONDS));
  const fadeSamples = Math.min(Math.floor(length * 0.25), Math.floor(sampleRate * LOOP_CROSSFADE_SECONDS));
  const buffer = ctx.createBuffer(2, length, sampleRate);
  const rng = createMulberry32(0x5645594c);

  for (let ch = 0; ch < 2; ch++) {
    const channelData = buffer.getChannelData(ch);
    const total = length + fadeSamples;
    const raw = new Float32Array(total);

    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    let peak = 0.0001;

    for (let i = 0; i < total; i++) {
      const white = rng() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      const sample = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
      b6 = white * 0.115926;
      raw[i] = sample;
      const abs = Math.abs(sample);
      if (abs > peak) peak = abs;
    }

    const norm = 0.36 / peak;
    for (let i = 0; i < length; i++) {
      channelData[i] = raw[i] * norm;
    }

    for (let i = 0; i < fadeSamples; i++) {
      const t = i / fadeSamples;
      const inWeight = Math.sin(t * Math.PI * 0.5);
      const outWeight = Math.cos(t * Math.PI * 0.5);
      channelData[i] = raw[i] * norm * inWeight + raw[length + i] * norm * outWeight;
    }
  }

  return buffer;
}

export function createRoomToneController(host: RoomToneHost) {
  let currentArchetype: RoomArchetype = 'grand_nave';
  let currentTone: RoomToneType = getRoomToneForArchetype(currentArchetype);
  let noiseBuffer: AudioBuffer | null = null;
  let cachedCtx: AudioContext | null = null;
  let roomToneBusGain: GainNode | null = null;
  let duckLevel = 1;
  let activeLayer: RoomToneLayer | null = null;
  const fadingLayers: RoomToneLayer[] = [];
  let layerSequence = 0;

  function ensureGraphResources(): { ctx: AudioContext; bus: GainNode; buffer: AudioBuffer } | null {
    const ctx = host.getContext();
    const ambienceBus = host.getAmbienceBus();
    if (!ctx || !ambienceBus) return null;

    if (cachedCtx !== ctx) {
      cachedCtx = ctx;
      noiseBuffer = createSeamlessPinkNoiseBuffer(ctx);
      roomToneBusGain = ctx.createGain();
      roomToneBusGain.gain.setValueAtTime(duckLevel, ctx.currentTime);
      roomToneBusGain.connect(ambienceBus);
    } else if (!roomToneBusGain) {
      roomToneBusGain = ctx.createGain();
      roomToneBusGain.gain.setValueAtTime(duckLevel, ctx.currentTime);
      roomToneBusGain.connect(ambienceBus);
    }

    if (!noiseBuffer) {
      noiseBuffer = createSeamlessPinkNoiseBuffer(ctx);
    }

    return { ctx, bus: roomToneBusGain, buffer: noiseBuffer };
  }

  function removeFadingLayer(layer: RoomToneLayer): void {
    const idx = fadingLayers.indexOf(layer);
    if (idx !== -1) fadingLayers.splice(idx, 1);
  }

  function startLayer(tone: RoomToneType, fadeInSec: number): void {
    const res = ensureGraphResources();
    if (!res) return;

    const { ctx, bus, buffer } = res;
    const preset = ROOM_TONE_PRESETS[tone];
    const now = ctx.currentTime;

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;

    const primaryFilter = ctx.createBiquadFilter();
    primaryFilter.type = preset.primaryType;
    primaryFilter.frequency.setValueAtTime(preset.primaryFreq, now);
    primaryFilter.Q.setValueAtTime(preset.primaryQ, now);

    const primaryGain = ctx.createGain();
    primaryGain.gain.setValueAtTime(preset.primaryGain, now);

    const secondaryFilter = ctx.createBiquadFilter();
    secondaryFilter.type = preset.secondaryType;
    secondaryFilter.frequency.setValueAtTime(preset.secondaryFreq, now);
    secondaryFilter.Q.setValueAtTime(preset.secondaryQ, now);

    const secondaryGain = ctx.createGain();
    secondaryGain.gain.setValueAtTime(preset.secondaryGain, now);

    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(preset.lfoRateHz, now);

    const lfoDepth = ctx.createGain();
    lfoDepth.gain.setValueAtTime(preset.lfoDepthHz, now);

    const layerGain = ctx.createGain();
    layerGain.gain.setValueAtTime(0.0001, now);
    layerGain.gain.linearRampToValueAtTime(preset.level, now + Math.max(0.05, fadeInSec));

    source.connect(primaryFilter);
    primaryFilter.connect(primaryGain);
    primaryGain.connect(layerGain);

    source.connect(secondaryFilter);
    secondaryFilter.connect(secondaryGain);
    secondaryGain.connect(layerGain);

    lfo.connect(lfoDepth);
    lfoDepth.connect(primaryFilter.frequency);

    layerGain.connect(bus);

    let voice: RoomToneVoiceHandle | null = null;
    const layer: RoomToneLayer = {
      tone,
      layerGain,
      targetLevel: preset.level,
      stopped: false,
      cleanupTimer: null,
      stopNow: () => {
        if (layer.stopped) return;
        layer.stopped = true;
        if (layer.cleanupTimer !== null && typeof window !== 'undefined') {
          window.clearTimeout(layer.cleanupTimer);
          layer.cleanupTimer = null;
        }
        try {
          source.stop();
          lfo.stop();
        } catch {
          // Ignore nodes already stopped.
        }
        source.disconnect();
        primaryFilter.disconnect();
        primaryGain.disconnect();
        secondaryFilter.disconnect();
        secondaryGain.disconnect();
        lfo.disconnect();
        lfoDepth.disconnect();
        layerGain.disconnect();
        voice?.release();
        if (activeLayer === layer) {
          activeLayer = null;
        }
        removeFadingLayer(layer);
      },
    };

    voice = host.allocateVoice('ambience', layer.stopNow);
    activeLayer = layer;

    const startOffset = ((layerSequence++ * 2.37) % Math.max(1, buffer.duration - 0.1));
    source.start(now, startOffset);
    lfo.start(now);
  }

  function fadeOutLayer(layer: RoomToneLayer, fadeOutSec: number): void {
    const ctx = host.getContext();
    if (!ctx || layer.stopped) {
      layer.stopNow();
      return;
    }

    const now = ctx.currentTime;
    const dur = Math.max(0.05, fadeOutSec);
    const param = layer.layerGain.gain;
    const currentValue = Math.max(0.0001, param.value || layer.targetLevel);
    param.cancelScheduledValues(now);
    param.setValueAtTime(currentValue, now);
    param.linearRampToValueAtTime(0.0001, now + dur);

    if (!fadingLayers.includes(layer)) {
      fadingLayers.push(layer);
    }

    if (layer.cleanupTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(layer.cleanupTimer);
    }
    if (typeof window !== 'undefined') {
      layer.cleanupTimer = window.setTimeout(() => {
        layer.stopNow();
      }, Math.ceil((dur + 0.08) * 1000));
    } else {
      layer.stopNow();
    }
  }

  function switchToTone(nextTone: RoomToneType, fadeSec: number): void {
    const prev = activeLayer;
    if (prev && !prev.stopped) {
      if (prev.tone === nextTone) return;
      activeLayer = null;
      // Keep at most one outgoing crossfade layer so room tone never uses > 2 voices.
      while (fadingLayers.length > 0) {
        const oldest = fadingLayers.shift();
        oldest?.stopNow();
      }
      fadeOutLayer(prev, fadeSec);
    }

    if (host.getContext() && host.getAmbienceBus()) {
      startLayer(nextTone, fadeSec);
    }
  }

  return {
    setArchetype(archetype: RoomArchetype): RoomToneType {
      currentArchetype = archetype;
      const nextTone = getRoomToneForArchetype(archetype);
      const toneChanged = nextTone !== currentTone;
      currentTone = nextTone;

      if (toneChanged || !activeLayer || activeLayer.stopped) {
        switchToTone(nextTone, ROOM_TONE_CROSSFADE_SEC);
      }

      return currentTone;
    },

    ensureStarted(): void {
      if (!activeLayer || activeLayer.stopped) {
        startLayer(currentTone, 1.2);
      }
    },

    stopAll(): void {
      if (activeLayer) {
        activeLayer.stopNow();
        activeLayer = null;
      }
      while (fadingLayers.length > 0) {
        fadingLayers.pop()?.stopNow();
      }
    },

    setDuck(target: number, rampSec = 0.45): void {
      const clamped = Number.isFinite(target) ? Math.max(0, Math.min(1, target)) : 1;
      duckLevel = clamped;
      const ctx = host.getContext();
      if (!ctx || !roomToneBusGain) return;
      const now = ctx.currentTime;
      const param = roomToneBusGain.gain;
      const dur = Math.max(0.04, rampSec);
      param.cancelScheduledValues(now);
      param.setValueAtTime(param.value, now);
      param.linearRampToValueAtTime(clamped, now + dur);
    },

    pulseDuck(dipLevel: number, holdSec = 1.0, recoverSec = 1.1): void {
      const ctx = host.getContext();
      if (!ctx || !roomToneBusGain) return;
      const target = Math.min(duckLevel, Math.max(0, Math.min(1, dipLevel)));
      const now = ctx.currentTime;
      const param = roomToneBusGain.gain;
      param.cancelScheduledValues(now);
      param.setValueAtTime(param.value, now);
      param.linearRampToValueAtTime(target, now + 0.35);
      param.setValueAtTime(target, now + 0.35 + Math.max(0.1, holdSec));
      param.linearRampToValueAtTime(duckLevel, now + 0.35 + Math.max(0.1, holdSec) + Math.max(0.2, recoverSec));
    },

    getState(): RoomToneStateSnapshot {
      return {
        roomTone: currentTone,
        roomArchetype: currentArchetype,
        roomToneActive: activeLayer !== null && !activeLayer.stopped,
        roomToneCrossfading: fadingLayers.length > 0,
        roomToneDuck: duckLevel,
      };
    },
  };
}

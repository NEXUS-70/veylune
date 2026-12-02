import type { SurfaceKind } from '../lib/world';

export type FootstepSurface = SurfaceKind;
export type FootstepGait = 'walk' | 'sprint' | 'crouch' | 'land';

export interface FootstepVoiceHandle {
  release: () => void;
}

export interface FootstepHost {
  getContext: () => AudioContext | null;
  getSfxBus: () => GainNode | null;
  allocateVoice: (bus: 'sfx', stop: () => void) => FootstepVoiceHandle;
}

export interface FootstepGaitModifier {
  gain: number;
  pitch: number;
  durationScale: number;
  attackSec: number;
}

export const FOOTSTEP_GAIT_MODIFIERS: Record<FootstepGait, FootstepGaitModifier> = {
  walk: { gain: 0.24, pitch: 1.0, durationScale: 1.0, attackSec: 0.005 },
  sprint: { gain: 0.34, pitch: 1.12, durationScale: 0.84, attackSec: 0.003 },
  crouch: { gain: 0.055, pitch: 0.78, durationScale: 1.18, attackSec: 0.012 },
  land: { gain: 0.48, pitch: 0.68, durationScale: 1.45, attackSec: 0.002 },
};

export interface FootstepSurfacePreset {
  durationSec: number;
  gainScale: number;
  noiseType: BiquadFilterType;
  noiseFreq: number;
  noiseQ: number;
  noiseMix: number;
  bodyStartFreq: number;
  bodyEndFreq: number;
  bodyWave: OscillatorType;
  bodyMix: number;
  overtoneStartFreq: number;
  overtoneEndFreq: number;
  overtoneMix: number;
  shardFreqs?: readonly number[];
}

export const FOOTSTEP_SURFACE_PRESETS: Record<FootstepSurface, FootstepSurfacePreset> = {
  stone: {
    durationSec: 0.095,
    gainScale: 1.0,
    noiseType: 'bandpass',
    noiseFreq: 1450,
    noiseQ: 1.9,
    noiseMix: 0.72,
    bodyStartFreq: 185,
    bodyEndFreq: 86,
    bodyWave: 'triangle',
    bodyMix: 0.56,
    overtoneStartFreq: 420,
    overtoneEndFreq: 210,
    overtoneMix: 0.14,
  },
  wood: {
    durationSec: 0.115,
    gainScale: 1.05,
    noiseType: 'bandpass',
    noiseFreq: 720,
    noiseQ: 2.5,
    noiseMix: 0.48,
    bodyStartFreq: 142,
    bodyEndFreq: 72,
    bodyWave: 'sine',
    bodyMix: 0.75,
    overtoneStartFreq: 288,
    overtoneEndFreq: 165,
    overtoneMix: 0.3,
  },
  rug: {
    durationSec: 0.085,
    gainScale: 0.62,
    noiseType: 'lowpass',
    noiseFreq: 330,
    noiseQ: 0.7,
    noiseMix: 0.82,
    bodyStartFreq: 88,
    bodyEndFreq: 50,
    bodyWave: 'sine',
    bodyMix: 0.42,
    overtoneStartFreq: 0,
    overtoneEndFreq: 0,
    overtoneMix: 0,
  },
  glass: {
    durationSec: 0.15,
    gainScale: 0.95,
    noiseType: 'bandpass',
    noiseFreq: 3800,
    noiseQ: 1.35,
    noiseMix: 0.9,
    bodyStartFreq: 240,
    bodyEndFreq: 120,
    bodyWave: 'triangle',
    bodyMix: 0.28,
    overtoneStartFreq: 0,
    overtoneEndFreq: 0,
    overtoneMix: 0,
    shardFreqs: [2450, 3680, 4950],
  },
};

export interface FootstepStateSnapshot {
  lastSurface: FootstepSurface | null;
  lastGait: FootstepGait | null;
  stepCount: number;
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

function createFootstepNoiseBuffer(ctx: AudioContext): AudioBuffer {
  const sampleRate = ctx.sampleRate || 44100;
  const length = Math.max(512, Math.floor(sampleRate * 0.3));
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);
  const rng = createMulberry32(0x46545350);

  let prev = 0;
  for (let i = 0; i < length; i++) {
    const white = rng() * 2 - 1;
    // Slight high-mid tilt with mild smoothing for natural footstep transients.
    const sample = white * 0.78 - prev * 0.18;
    prev = white;
    data[i] = Math.max(-1, Math.min(1, sample));
  }
  return buffer;
}

export function createFootstepController(host: FootstepHost) {
  let cachedCtx: AudioContext | null = null;
  let noiseBuffer: AudioBuffer | null = null;
  let stepCounter = 0;
  let lastSurface: FootstepSurface | null = null;
  let lastGait: FootstepGait | null = null;
  let lcgState = 0x13579bdf;

  function nextMicroJitter(): number {
    lcgState = (Math.imul(lcgState, 1664525) + 1013904223) >>> 0;
    const unit = (lcgState >>> 0) / 4294967296;
    return 0.95 + unit * 0.1;
  }

  function ensureNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (cachedCtx !== ctx || !noiseBuffer) {
      cachedCtx = ctx;
      noiseBuffer = createFootstepNoiseBuffer(ctx);
    }
    return noiseBuffer;
  }

  function play(surface: FootstepSurface, gait: FootstepGait): boolean {
    const ctx = host.getContext();
    const sfxBus = host.getSfxBus();
    if (!ctx || !sfxBus || ctx.state !== 'running') {
      return false;
    }

    const preset = FOOTSTEP_SURFACE_PRESETS[surface];
    const mod = FOOTSTEP_GAIT_MODIFIERS[gait];
    const buffer = ensureNoiseBuffer(ctx);

    stepCounter += 1;
    lastSurface = surface;
    lastGait = gait;

    const strideTilt = stepCounter % 2 === 0 ? 1.035 : 0.965;
    const pitchFactor = mod.pitch * strideTilt * nextMicroJitter();
    const duration = Math.max(0.05, preset.durationSec * mod.durationScale);
    const peakGain = Math.max(0.002, mod.gain * preset.gainScale);
    const now = ctx.currentTime;

    const stepGain = ctx.createGain();
    stepGain.gain.setValueAtTime(0.0001, now);
    stepGain.gain.linearRampToValueAtTime(peakGain, now + mod.attackSec);
    stepGain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    stepGain.connect(sfxBus);

    const stopAt = now + duration + 0.02;
    const stoppables: Array<{ stop: (when?: number) => void; disconnect: () => void }> = [];
    const disconnectables: Array<{ disconnect: () => void }> = [stepGain];

    // Filtered noise transient
    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = buffer;
    noiseSrc.playbackRate.setValueAtTime(Math.max(0.5, Math.min(2.0, pitchFactor)), now);

    const noiseFilter = ctx.createBiquadFilter();
    noiseFilter.type = preset.noiseType;
    noiseFilter.frequency.setValueAtTime(
      Math.min(14000, preset.noiseFreq * pitchFactor),
      now
    );
    noiseFilter.Q.setValueAtTime(preset.noiseQ, now);

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(preset.noiseMix, now);

    noiseSrc.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(stepGain);
    noiseSrc.start(now);
    noiseSrc.stop(stopAt);
    stoppables.push(noiseSrc);
    disconnectables.push(noiseFilter, noiseGain);

    // Resonant low impact body
    if (preset.bodyMix > 0 && preset.bodyStartFreq > 0) {
      const bodyOsc = ctx.createOscillator();
      bodyOsc.type = preset.bodyWave;
      bodyOsc.frequency.setValueAtTime(preset.bodyStartFreq * pitchFactor, now);
      bodyOsc.frequency.exponentialRampToValueAtTime(
        Math.max(28, preset.bodyEndFreq * pitchFactor),
        now + duration * 0.72
      );

      const bodyGain = ctx.createGain();
      bodyGain.gain.setValueAtTime(preset.bodyMix, now);
      bodyGain.gain.exponentialRampToValueAtTime(0.0001, now + duration * 0.85);

      bodyOsc.connect(bodyGain);
      bodyGain.connect(stepGain);
      bodyOsc.start(now);
      bodyOsc.stop(stopAt);
      stoppables.push(bodyOsc);
      disconnectables.push(bodyGain);
    }

    // Secondary wood/stone resonance overtone
    if (preset.overtoneMix > 0 && preset.overtoneStartFreq > 0) {
      const overOsc = ctx.createOscillator();
      overOsc.type = 'triangle';
      overOsc.frequency.setValueAtTime(preset.overtoneStartFreq * pitchFactor, now);
      overOsc.frequency.exponentialRampToValueAtTime(
        Math.max(40, preset.overtoneEndFreq * pitchFactor),
        now + duration * 0.6
      );

      const overGain = ctx.createGain();
      overGain.gain.setValueAtTime(preset.overtoneMix, now);
      overGain.gain.exponentialRampToValueAtTime(0.0001, now + duration * 0.65);

      overOsc.connect(overGain);
      overGain.connect(stepGain);
      overOsc.start(now);
      overOsc.stop(stopAt);
      stoppables.push(overOsc);
      disconnectables.push(overGain);
    }

    // Crystalline glass shard tinkle bursts
    if (preset.shardFreqs && preset.shardFreqs.length > 0) {
      for (let i = 0; i < preset.shardFreqs.length; i++) {
        const delay = i * 0.015;
        const shardStart = now + delay;
        const shardEnd = Math.min(now + duration, shardStart + 0.055);
        if (shardEnd <= shardStart + 0.01) continue;

        const shardOsc = ctx.createOscillator();
        shardOsc.type = 'sine';
        shardOsc.frequency.setValueAtTime(preset.shardFreqs[i] * pitchFactor, shardStart);

        const shardGain = ctx.createGain();
        shardGain.gain.setValueAtTime(0.0001, shardStart);
        shardGain.gain.linearRampToValueAtTime(0.24 / (i + 1), shardStart + 0.003);
        shardGain.gain.exponentialRampToValueAtTime(0.0001, shardEnd);

        shardOsc.connect(shardGain);
        shardGain.connect(stepGain);
        shardOsc.start(shardStart);
        shardOsc.stop(shardEnd + 0.01);
        stoppables.push(shardOsc);
        disconnectables.push(shardGain);
      }
    }

    let cleaned = false;
    let voice: FootstepVoiceHandle | null = null;
    let fallbackTimer: ReturnType<typeof setTimeout> | null = null;

    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      if (fallbackTimer !== null) {
        clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
      for (const node of stoppables) {
        try {
          node.stop();
        } catch {
          // Already stopped.
        }
        node.disconnect();
      }
      for (const node of disconnectables) {
        node.disconnect();
      }
      voice?.release();
    };

    voice = host.allocateVoice('sfx', cleanup);
    noiseSrc.onended = cleanup;
    if (typeof setTimeout === 'function') {
      fallbackTimer = setTimeout(cleanup, Math.ceil((duration + 0.08) * 1000));
    }

    return true;
  }

  function getState(): FootstepStateSnapshot {
    return {
      lastSurface,
      lastGait,
      stepCount: stepCounter,
    };
  }

  return {
    play,
    getState,
  };
}

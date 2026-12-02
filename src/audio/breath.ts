export type BreathPhase = 'inhale' | 'exhale';

export interface BreathVoiceHandle {
  release: () => void;
}

export interface BreathHost {
  getContext: () => AudioContext | null;
  getSfxBus: () => GainNode | null;
  allocateVoice: (bus: 'sfx', stop: () => void) => BreathVoiceHandle;
}

export interface BreathStateSnapshot {
  active: boolean;
  breathCount: number;
  lastPhase: BreathPhase | null;
  lastIntensity: number;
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

function createBreathNoiseBuffer(ctx: AudioContext): AudioBuffer {
  const sampleRate = ctx.sampleRate || 44100;
  const length = Math.max(1024, Math.floor(sampleRate * 1.1));
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);
  const rng = createMulberry32(0x42525448);

  // Soft pink-weighted air noise for realistic breath texture.
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  for (let i = 0; i < length; i++) {
    const white = rng() * 2 - 1;
    b0 = 0.99765 * b0 + white * 0.099046;
    b1 = 0.963 * b1 + white * 0.2965164;
    b2 = 0.57 * b2 + white * 1.0526913;
    const pink = (b0 + b1 + b2 + white * 0.1848) * 0.14;
    data[i] = Math.max(-1, Math.min(1, pink));
  }

  return buffer;
}

/**
 * Synthesizes paced heavy breath audio via filtered noise on the SFX bus.
 * Enforces single-voice non-overlapping playback under the shared voice cap.
 */
export function createBreathController(host: BreathHost) {
  let cachedCtx: AudioContext | null = null;
  let noiseBuffer: AudioBuffer | null = null;
  let activeCleanup: (() => void) | null = null;
  let breathCount = 0;
  let lastPhase: BreathPhase | null = null;
  let lastIntensity = 0;

  function ensureNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (cachedCtx !== ctx || !noiseBuffer) {
      cachedCtx = ctx;
      noiseBuffer = createBreathNoiseBuffer(ctx);
    }
    return noiseBuffer;
  }

  function play(intensity: number, phase: BreathPhase = 'exhale'): boolean {
    const ctx = host.getContext();
    const sfxBus = host.getSfxBus();
    if (!ctx || !sfxBus || ctx.state !== 'running') {
      return false;
    }

    // Never overlap heavy breaths on top of an already-playing breath voice.
    if (activeCleanup !== null) {
      return false;
    }

    const clampedIntensity = Math.max(0, Math.min(1, Number.isFinite(intensity) ? intensity : 0));
    if (clampedIntensity <= 0.02) {
      return false;
    }

    const buffer = ensureNoiseBuffer(ctx);
    const now = ctx.currentTime;
    const isInhale = phase === 'inhale';
    const duration = isInhale ? 0.42 + clampedIntensity * 0.1 : 0.52 + clampedIntensity * 0.14;
    const peakGain = 0.035 + clampedIntensity * 0.085;
    const startFreq = isInhale ? 680 + clampedIntensity * 220 : 540 + clampedIntensity * 140;
    const endFreq = isInhale ? 920 + clampedIntensity * 200 : 340 + clampedIntensity * 80;

    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = buffer;

    const bandpass = ctx.createBiquadFilter();
    bandpass.type = 'bandpass';
    bandpass.frequency.setValueAtTime(startFreq, now);
    bandpass.frequency.exponentialRampToValueAtTime(Math.max(180, endFreq), now + duration * 0.88);
    bandpass.Q.setValueAtTime(isInhale ? 1.55 : 1.25, now);

    const lowpass = ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.setValueAtTime(isInhale ? 2400 : 1850, now);
    lowpass.Q.setValueAtTime(0.6, now);

    const breathGain = ctx.createGain();
    breathGain.gain.setValueAtTime(0.0001, now);
    breathGain.gain.linearRampToValueAtTime(peakGain, now + duration * 0.28);
    breathGain.gain.linearRampToValueAtTime(peakGain * 0.72, now + duration * 0.55);
    breathGain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    noiseSrc.connect(bandpass);
    bandpass.connect(lowpass);
    lowpass.connect(breathGain);
    breathGain.connect(sfxBus);

    breathCount += 1;
    lastPhase = phase;
    lastIntensity = clampedIntensity;

    let cleaned = false;
    let voice: BreathVoiceHandle | null = null;
    let fallbackTimer: ReturnType<typeof setTimeout> | null = null;

    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      if (activeCleanup === cleanup) {
        activeCleanup = null;
      }
      if (fallbackTimer !== null) {
        clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
      try {
        noiseSrc.stop();
      } catch {
        // Already stopped.
      }
      noiseSrc.disconnect();
      bandpass.disconnect();
      lowpass.disconnect();
      breathGain.disconnect();
      voice?.release();
    };

    activeCleanup = cleanup;
    voice = host.allocateVoice('sfx', cleanup);
    noiseSrc.onended = cleanup;
    noiseSrc.start(now);
    noiseSrc.stop(now + duration + 0.02);

    if (typeof setTimeout === 'function') {
      fallbackTimer = setTimeout(cleanup, Math.ceil((duration + 0.08) * 1000));
    }

    return true;
  }

  function stop(): void {
    activeCleanup?.();
  }

  function getState(): BreathStateSnapshot {
    return {
      active: activeCleanup !== null,
      breathCount,
      lastPhase,
      lastIntensity,
    };
  }

  return {
    play,
    stop,
    getState,
  };
}

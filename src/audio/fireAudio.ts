export const FIRE_AUDIO_LEVEL = 0.24;
export const FIRE_REF_DISTANCE = 2.0;
export const FIRE_MAX_DISTANCE = 24.0;
export const FIRE_ROLLOFF_FACTOR = 1.5;

export interface FireAudioVoiceHandle {
  release: () => void;
}

export interface FireAudioHost {
  getContext: () => AudioContext | null;
  getAmbienceBus: () => GainNode | null;
  allocateVoice: (bus: 'ambience', stop: () => void) => FireAudioVoiceHandle;
}

export interface FireAudioStateSnapshot {
  fireAudioActive: boolean;
  x: number;
  y: number;
  z: number;
  intensity: number;
}

interface ActiveFireLayer {
  layerGain: GainNode;
  panner: PannerNode;
  stopped: boolean;
  cleanupTimer: ReturnType<typeof setTimeout> | null;
  stopNow: () => void;
}

/**
 * Pure inverse-distance attenuation curve matching the spatial HRTF panner (`ref=2m, max=24m`).
 */
export function computeFireDistanceAttenuation(distMeters: number): number {
  if (!Number.isFinite(distMeters) || distMeters < 0) return 1;
  if (distMeters >= FIRE_MAX_DISTANCE) return 0;
  const clamped = Math.max(FIRE_REF_DISTANCE, distMeters);
  const inv =
    FIRE_REF_DISTANCE /
    (FIRE_REF_DISTANCE + FIRE_ROLLOFF_FACTOR * (clamped - FIRE_REF_DISTANCE));
  const tailFade = Math.max(0, 1 - Math.max(0, (clamped - 18) / (FIRE_MAX_DISTANCE - 18)));
  return Math.max(0, Math.min(1, inv * tailFade));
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

function createFireRoarAndCrackleBuffer(ctx: AudioContext): AudioBuffer {
  const sampleRate = ctx.sampleRate || 44100;
  const seconds = 4;
  const length = Math.max(1024, Math.floor(sampleRate * seconds));
  const fadeSamples = Math.min(Math.floor(length * 0.2), Math.floor(sampleRate * 0.25));
  const total = length + fadeSamples;
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const channel = buffer.getChannelData(0);
  const raw = new Float32Array(total);
  const rng = createMulberry32(0x46495245);

  let roar = 0;
  let mid = 0;
  for (let i = 0; i < total; i++) {
    const white = rng() * 2 - 1;
    roar = roar * 0.94 + white * 0.06;
    mid = mid * 0.78 + white * 0.22;
    const snap = rng() > 0.9982 ? (rng() * 2 - 1) * 1.25 : 0;
    raw[i] = Math.max(-1, Math.min(1, roar * 0.72 + mid * 0.24 + snap));
  }

  for (let i = 0; i < length; i++) {
    channel[i] = raw[i];
  }
  for (let i = 0; i < fadeSamples; i++) {
    const t = i / fadeSamples;
    channel[i] =
      raw[i] * Math.sin(t * Math.PI * 0.5) +
      raw[length + i] * Math.cos(t * Math.PI * 0.5);
  }
  return buffer;
}

export function createFireAudioController(host: FireAudioHost) {
  let desiredActive = false;
  let srcX = 0;
  let srcY = 0;
  let srcZ = 0;
  let srcIntensity = 1;
  let cachedCtx: AudioContext | null = null;
  let fireBuffer: AudioBuffer | null = null;
  let activeLayer: ActiveFireLayer | null = null;

  function ensureBuffer(ctx: AudioContext): AudioBuffer {
    if (cachedCtx !== ctx || !fireBuffer) {
      cachedCtx = ctx;
      fireBuffer = createFireRoarAndCrackleBuffer(ctx);
    }
    return fireBuffer;
  }

  function startLayer(): void {
    const ctx = host.getContext();
    const ambienceBus = host.getAmbienceBus();
    if (!ctx || !ambienceBus || ctx.state === 'closed' || activeLayer) return;

    const now = ctx.currentTime;
    const buffer = ensureBuffer(ctx);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1150, now);
    filter.Q.setValueAtTime(0.6, now);

    const layerGain = ctx.createGain();
    layerGain.gain.setValueAtTime(0.0001, now);
    layerGain.gain.linearRampToValueAtTime(FIRE_AUDIO_LEVEL * srcIntensity, now + 0.35);

    const panner = ctx.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = FIRE_REF_DISTANCE;
    panner.maxDistance = FIRE_MAX_DISTANCE;
    panner.rolloffFactor = FIRE_ROLLOFF_FACTOR;
    panner.positionX.setValueAtTime(srcX, now);
    panner.positionY.setValueAtTime(srcY, now);
    panner.positionZ.setValueAtTime(srcZ, now);

    source.connect(filter);
    filter.connect(layerGain);
    layerGain.connect(panner);
    panner.connect(ambienceBus);

    const layer: ActiveFireLayer = {
      layerGain,
      panner,
      stopped: false,
      cleanupTimer: null,
      stopNow: () => {
        if (layer.stopped) return;
        layer.stopped = true;
        if (layer.cleanupTimer) {
          clearTimeout(layer.cleanupTimer);
          layer.cleanupTimer = null;
        }
        try {
          source.stop();
        } catch {
          // Ignore already stopped
        }
        source.disconnect();
        filter.disconnect();
        layerGain.disconnect();
        panner.disconnect();
        voice.release();
        if (activeLayer === layer) activeLayer = null;
      },
    };

    const voice = host.allocateVoice('ambience', () => layer.stopNow());
    activeLayer = layer;
    source.start(now);
  }

  function stopLayer(): void {
    const layer = activeLayer;
    if (!layer || layer.stopped) return;
    activeLayer = null;
    const ctx = host.getContext();
    if (!ctx || ctx.state === 'closed') {
      layer.stopNow();
      return;
    }
    const now = ctx.currentTime;
    layer.layerGain.gain.cancelScheduledValues(now);
    layer.layerGain.gain.setValueAtTime(Math.max(0.0001, layer.layerGain.gain.value), now);
    layer.layerGain.gain.linearRampToValueAtTime(0.0001, now + 0.25);
    layer.cleanupTimer = setTimeout(() => layer.stopNow(), 300);
  }

  function setSource(active: boolean, x: number, y: number, z: number, intensity = 1): void {
    desiredActive = active;
    srcX = x;
    srcY = y;
    srcZ = z;
    srcIntensity = Math.max(0.1, Math.min(2, intensity));

    if (!active) {
      stopLayer();
      return;
    }
    if (!activeLayer) {
      startLayer();
      return;
    }
    const ctx = host.getContext();
    if (ctx && ctx.state !== 'closed') {
      const now = ctx.currentTime;
      activeLayer.panner.positionX.setValueAtTime(srcX, now);
      activeLayer.panner.positionY.setValueAtTime(srcY, now);
      activeLayer.panner.positionZ.setValueAtTime(srcZ, now);
      activeLayer.layerGain.gain.setTargetAtTime(FIRE_AUDIO_LEVEL * srcIntensity, now, 0.12);
    }
  }

  function ensureSynced(): void {
    if (desiredActive && !activeLayer) {
      startLayer();
    } else if (!desiredActive && activeLayer) {
      stopLayer();
    }
  }

  function getState(): FireAudioStateSnapshot {
    return {
      fireAudioActive: activeLayer !== null && !activeLayer.stopped,
      x: srcX,
      y: srcY,
      z: srcZ,
      intensity: srcIntensity,
    };
  }

  return { setSource, ensureSynced, getState };
}

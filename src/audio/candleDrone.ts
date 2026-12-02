export const CANDLE_DRONE_LEVEL = 0.036;
export const CANDLE_DRONE_FADE_IN_SEC = 0.24;
export const CANDLE_DRONE_FADE_OUT_SEC = 0.18;

export interface CandleDroneVoiceHandle {
  release: () => void;
}

export interface CandleDroneHost {
  getContext: () => AudioContext | null;
  getAmbienceBus: () => GainNode | null;
  allocateVoice: (bus: 'ambience', stop: () => void) => CandleDroneVoiceHandle;
}

export interface CandleDroneStateSnapshot {
  candleLit: boolean;
  candleDroneActive: boolean;
}

interface ActiveCandleLayer {
  layerGain: GainNode;
  stopped: boolean;
  cleanupTimer: ReturnType<typeof setTimeout> | null;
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
 * Generates a short seamless warm wick-crackle noise buffer (4 seconds, cross-faded wrap).
 */
function createCandleCrackleBuffer(ctx: AudioContext): AudioBuffer {
  const sampleRate = ctx.sampleRate || 44100;
  const seconds = 4;
  const length = Math.max(1024, Math.floor(sampleRate * seconds));
  const fadeSamples = Math.min(Math.floor(length * 0.2), Math.floor(sampleRate * 0.25));
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const channel = buffer.getChannelData(0);
  const total = length + fadeSamples;
  const raw = new Float32Array(total);
  const rng = createMulberry32(0x434e444c);

  let lp = 0;
  for (let i = 0; i < total; i++) {
    const white = rng() * 2 - 1;
    // Soft hiss plus rare tiny wax-wick pops
    const pop = rng() > 0.9988 ? (rng() * 2 - 1) * 1.45 : 0;
    lp = lp * 0.68 + white * 0.32;
    raw[i] = Math.max(-1, Math.min(1, lp * 0.22 + pop));
  }

  for (let i = 0; i < length; i++) {
    channel[i] = raw[i];
  }
  for (let i = 0; i < fadeSamples; i++) {
    const t = i / fadeSamples;
    channel[i] = raw[i] * Math.sin(t * Math.PI * 0.5) + raw[length + i] * Math.cos(t * Math.PI * 0.5);
  }

  return buffer;
}

export function createCandleDroneController(host: CandleDroneHost) {
  let candleLit = true;
  let cachedCtx: AudioContext | null = null;
  let crackleBuffer: AudioBuffer | null = null;
  let activeLayer: ActiveCandleLayer | null = null;
  let fadingLayer: ActiveCandleLayer | null = null;

  function ensureCrackleBuffer(ctx: AudioContext): AudioBuffer {
    if (cachedCtx !== ctx || !crackleBuffer) {
      cachedCtx = ctx;
      crackleBuffer = createCandleCrackleBuffer(ctx);
    }
    return crackleBuffer;
  }

  function startLayer(): void {
    const ctx = host.getContext();
    const ambienceBus = host.getAmbienceBus();
    if (!ctx || !ambienceBus || ctx.state === 'closed') return;

    if (fadingLayer) {
      fadingLayer.stopNow();
      fadingLayer = null;
    }
    if (activeLayer) return;

    const buffer = ensureCrackleBuffer(ctx);
    const now = ctx.currentTime;

    const layerGain = ctx.createGain();
    layerGain.gain.setValueAtTime(0.0001, now);
    layerGain.gain.linearRampToValueAtTime(CANDLE_DRONE_LEVEL, now + CANDLE_DRONE_FADE_IN_SEC);
    layerGain.connect(ambienceBus);

    // Warm low flame hum
    const humOsc = ctx.createOscillator();
    humOsc.type = 'sine';
    humOsc.frequency.setValueAtTime(104, now);

    const harmonicOsc = ctx.createOscillator();
    harmonicOsc.type = 'triangle';
    harmonicOsc.frequency.setValueAtTime(208, now);

    const humGain = ctx.createGain();
    humGain.gain.setValueAtTime(0.55, now);

    const harmonicGain = ctx.createGain();
    harmonicGain.gain.setValueAtTime(0.14, now);

    // Subtle organic flame flutter LFO (~3.1 Hz)
    const flutterLfo = ctx.createOscillator();
    flutterLfo.type = 'sine';
    flutterLfo.frequency.setValueAtTime(3.1, now);

    const flutterDepth = ctx.createGain();
    flutterDepth.gain.setValueAtTime(0.08, now);

    // Subtle wick crackle & warm hiss
    const crackleSrc = ctx.createBufferSource();
    crackleSrc.buffer = buffer;
    crackleSrc.loop = true;

    const crackleFilter = ctx.createBiquadFilter();
    crackleFilter.type = 'bandpass';
    crackleFilter.frequency.setValueAtTime(2200, now);
    crackleFilter.Q.setValueAtTime(1.2, now);

    const crackleGain = ctx.createGain();
    crackleGain.gain.setValueAtTime(0.42, now);

    humOsc.connect(humGain);
    harmonicOsc.connect(harmonicGain);
    humGain.connect(layerGain);
    harmonicGain.connect(layerGain);

    flutterLfo.connect(flutterDepth);
    flutterDepth.connect(humGain.gain);

    crackleSrc.connect(crackleFilter);
    crackleFilter.connect(crackleGain);
    crackleGain.connect(layerGain);

    let voice: CandleDroneVoiceHandle | null = null;
    const layer: ActiveCandleLayer = {
      layerGain,
      stopped: false,
      cleanupTimer: null,
      stopNow: () => {
        if (layer.stopped) return;
        layer.stopped = true;
        if (layer.cleanupTimer !== null) {
          clearTimeout(layer.cleanupTimer);
          layer.cleanupTimer = null;
        }
        try {
          humOsc.stop();
          harmonicOsc.stop();
          flutterLfo.stop();
          crackleSrc.stop();
        } catch {
          // Already stopped.
        }
        humOsc.disconnect();
        harmonicOsc.disconnect();
        humGain.disconnect();
        harmonicGain.disconnect();
        flutterLfo.disconnect();
        flutterDepth.disconnect();
        crackleSrc.disconnect();
        crackleFilter.disconnect();
        crackleGain.disconnect();
        layerGain.disconnect();
        voice?.release();
        if (activeLayer === layer) activeLayer = null;
        if (fadingLayer === layer) fadingLayer = null;
      },
    };

    voice = host.allocateVoice('ambience', layer.stopNow);
    activeLayer = layer;

    humOsc.start(now);
    harmonicOsc.start(now);
    flutterLfo.start(now);
    crackleSrc.start(now);
  }

  function stopLayerSmoothly(): void {
    const layer = activeLayer;
    if (!layer || layer.stopped) return;
    activeLayer = null;
    fadingLayer = layer;

    const ctx = host.getContext();
    if (!ctx || ctx.state === 'closed') {
      layer.stopNow();
      return;
    }

    const now = ctx.currentTime;
    layer.layerGain.gain.cancelScheduledValues(now);
    layer.layerGain.gain.setValueAtTime(Math.max(0.0001, layer.layerGain.gain.value), now);
    layer.layerGain.gain.linearRampToValueAtTime(0.0001, now + CANDLE_DRONE_FADE_OUT_SEC);

    if (typeof setTimeout === 'function') {
      layer.cleanupTimer = setTimeout(() => {
        layer.stopNow();
      }, Math.ceil((CANDLE_DRONE_FADE_OUT_SEC + 0.03) * 1000));
    } else {
      layer.stopNow();
    }
  }

  function ensureSynced(): void {
    if (candleLit) {
      startLayer();
    } else {
      stopLayerSmoothly();
    }
  }

  function setLit(lit: boolean): boolean {
    const next = Boolean(lit);
    candleLit = next;
    ensureSynced();
    return candleLit;
  }

  function getState(): CandleDroneStateSnapshot {
    return {
      candleLit,
      candleDroneActive: Boolean(activeLayer && !activeLayer.stopped),
    };
  }

  return {
    ensureSynced,
    setLit,
    getState,
  };
}

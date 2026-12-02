import type { DirectorCue, DirectorCueKind } from '../lib/dreadDirector';

export interface DirectorVoiceHandle {
  release: () => void;
}

export interface DirectorPannerOptions {
  distanceModel?: DistanceModelType;
  refDistance?: number;
  maxDistance?: number;
  rolloffFactor?: number;
}

export interface DirectorEventsHost {
  getContext: () => AudioContext | null;
  getSfxBus: () => GainNode | null;
  allocateVoice: (bus: 'sfx', stop: () => void) => DirectorVoiceHandle;
  createHrtfPanner: (
    ctx: AudioContext,
    x: number,
    y: number,
    z: number,
    options?: DirectorPannerOptions
  ) => PannerNode;
}

export interface DirectorEventsStateSnapshot {
  eventCount: number;
  lastCueKind: DirectorCueKind | null;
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

function createEventNoiseBuffer(ctx: AudioContext): AudioBuffer {
  const sampleRate = ctx.sampleRate || 44100;
  const length = Math.max(1024, Math.floor(sampleRate * 1.8));
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);
  const rng = createMulberry32(0x44495245);

  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  for (let i = 0; i < length; i++) {
    const white = rng() * 2 - 1;
    b0 = 0.99765 * b0 + white * 0.099046;
    b1 = 0.963 * b1 + white * 0.2965164;
    b2 = 0.57 * b2 + white * 1.0526913;
    const pink = (b0 + b1 + b2 + white * 0.1848) * 0.16;
    data[i] = Math.max(-1, Math.min(1, pink * 0.7 + white * 0.22));
  }
  return buffer;
}

/**
 * Synthesizes spatialized HRTF SFX for Tier 0–4 Dread Director events on the SFX bus.
 * Uses only Web Audio timeline scheduling (no setTimeout/setInterval) and the shared 16-voice cap.
 */
export function createDirectorEventsController(host: DirectorEventsHost) {
  let cachedCtx: AudioContext | null = null;
  let noiseBuffer: AudioBuffer | null = null;
  let eventCount = 0;
  let lastCueKind: DirectorCueKind | null = null;
  let lcgState = 0x2468ace1;

  function nextJitter(min: number, max: number): number {
    lcgState = (Math.imul(lcgState, 1664525) + 1013904223) >>> 0;
    const unit = (lcgState >>> 0) / 4294967296;
    return min + unit * (max - min);
  }

  function ensureNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (cachedCtx !== ctx || !noiseBuffer) {
      cachedCtx = ctx;
      noiseBuffer = createEventNoiseBuffer(ctx);
    }
    return noiseBuffer;
  }

  function play(cue: DirectorCue): boolean {
    const ctx = host.getContext();
    const sfxBus = host.getSfxBus();
    if (!ctx || !sfxBus || ctx.state !== 'running') {
      return false;
    }

    const buffer = ensureNoiseBuffer(ctx);
    const now = ctx.currentTime;
    const jitter = nextJitter(0.93, 1.07);

    const panner = host.createHrtfPanner(ctx, cue.x, cue.y, cue.z, {
      distanceModel: 'inverse',
      refDistance: cue.kind === 'watcher_blink' ? 1.0 : cue.tier === 0 ? 1.8 : 1.3,
      maxDistance: cue.kind === 'watcher_blink' ? 16 : cue.tier === 0 ? 28 : 24,
      rolloffFactor: cue.kind === 'watcher_blink' ? 1.4 : cue.tier === 0 ? 1.15 : 1.3,
    });
    const outGain = ctx.createGain();
    outGain.connect(panner);
    panner.connect(sfxBus);

    const stoppables: Array<{ stop: (when?: number) => void; disconnect: () => void }> = [];
    const disconnectables: Array<{ disconnect: () => void }> = [outGain, panner];
    let primaryEndNode: AudioScheduledSourceNode | null = null;

    const addNoise = (
      startOffset: number,
      duration: number,
      filterType: BiquadFilterType,
      freqStart: number,
      freqEnd: number,
      q: number,
      gainPeak: number,
      attackRatio = 0.12
    ) => {
      const t0 = now + startOffset;
      const t1 = t0 + duration;
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.playbackRate.setValueAtTime(jitter, t0);

      const filter = ctx.createBiquadFilter();
      filter.type = filterType;
      filter.frequency.setValueAtTime(Math.max(40, freqStart), t0);
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), t1);
      filter.Q.setValueAtTime(q, t0);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(Math.max(0.001, gainPeak), t0 + duration * attackRatio);
      gain.gain.exponentialRampToValueAtTime(0.0001, t1);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(outGain);
      src.start(t0);
      src.stop(t1 + 0.02);

      stoppables.push(src);
      disconnectables.push(filter, gain);
      return src;
    };

    const addOsc = (
      startOffset: number,
      duration: number,
      wave: OscillatorType,
      freqStart: number,
      freqEnd: number,
      gainPeak: number,
      filterFreq?: number,
      filterQ = 3.5
    ) => {
      const t0 = now + startOffset;
      const t1 = t0 + duration;
      const osc = ctx.createOscillator();
      osc.type = wave;
      osc.frequency.setValueAtTime(Math.max(24, freqStart), t0);
      osc.frequency.exponentialRampToValueAtTime(Math.max(24, freqEnd), t1);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(Math.max(0.001, gainPeak), t0 + Math.min(0.04, duration * 0.2));
      gain.gain.exponentialRampToValueAtTime(0.0001, t1);

      if (filterFreq) {
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(filterFreq, t0);
        bp.Q.setValueAtTime(filterQ, t0);
        osc.connect(bp);
        bp.connect(gain);
        disconnectables.push(bp);
      } else {
        osc.connect(gain);
      }

      gain.connect(outGain);
      osc.start(t0);
      osc.stop(t1 + 0.02);

      stoppables.push(osc);
      disconnectables.push(gain);
      return osc;
    };

    outGain.gain.setValueAtTime(1.0, now);

    switch (cue.kind) {
      case 'tier0_creak': {
        primaryEndNode = addOsc(0, 0.72, 'sawtooth', 124 * jitter, 82 * jitter, 0.065, 520, 4.4);
        addNoise(0.02, 0.65, 'bandpass', 780, 560, 2.8, 0.045, 0.25);
        break;
      }
      case 'tier0_wind_sigh': {
        primaryEndNode = addNoise(0, 1.45, 'bandpass', 310 * jitter, 540, 2.2, 0.065, 0.34);
        addNoise(0.25, 1.15, 'lowpass', 420, 220, 0.8, 0.04, 0.35);
        break;
      }
      case 'tier0_settle': {
        primaryEndNode = addOsc(0, 0.24, 'triangle', 136 * jitter, 58, 0.075);
        addNoise(0, 0.16, 'bandpass', 640, 380, 2.1, 0.05, 0.08);
        break;
      }
      case 'tier1_creak': {
        primaryEndNode = addOsc(0, 0.88, 'sawtooth', 208 * jitter, 132 * jitter, 0.145, 720, 4.8);
        addOsc(0.08, 0.62, 'sawtooth', 318 * jitter, 244 * jitter, 0.07, 1320, 4.0);
        addNoise(0.03, 0.78, 'bandpass', 960, 680, 2.6, 0.085, 0.22);
        break;
      }
      case 'tier1_paper_rustle': {
        addNoise(0, 0.22, 'bandpass', 2550 * jitter, 3750, 1.8, 0.14, 0.15);
        addNoise(0.14, 0.24, 'bandpass', 3100, 2200, 1.9, 0.13, 0.18);
        primaryEndNode = addNoise(0.28, 0.34, 'bandpass', 2700, 3900, 1.7, 0.11, 0.2);
        break;
      }
      case 'tier1_book_fall': {
        // Brief shelf scrape, then heavy floor impact thud + fluttering pages at t + 0.22s.
        addNoise(0, 0.16, 'bandpass', 1150 * jitter, 780, 2.2, 0.085, 0.15);
        addOsc(0.22, 0.32, 'triangle', 124 * jitter, 40, 0.24);
        addNoise(0.22, 0.24, 'bandpass', 520, 210, 1.4, 0.22, 0.04);
        primaryEndNode = addNoise(0.26, 0.42, 'bandpass', 2350, 1650, 1.8, 0.08, 0.12);
        break;
      }
      case 'tier1_door_open': {
        // Latch click followed by wood-on-wood slide/hinge groan.
        addNoise(0, 0.08, 'bandpass', 1850 * jitter, 980, 2.4, 0.16, 0.06);
        addOsc(0, 0.1, 'triangle', 260 * jitter, 95, 0.13);
        primaryEndNode = addOsc(0.07, 0.72, 'sawtooth', 268 * jitter, 184 * jitter, 0.135, 760, 4.2);
        addNoise(0.07, 0.66, 'bandpass', 1020, 690, 2.5, 0.095, 0.18);
        break;
      }
      case 'tier1_footsteps_behind': {
        primaryEndNode = addNoise(0, 0.2, 'bandpass', 640 * jitter, 380, 1.6, 0.11, 0.12);
        addOsc(0, 0.15, 'triangle', 118 * jitter, 64, 0.1, 320, 2.2);
        break;
      }
      case 'shadow_footstep': {
        primaryEndNode = addNoise(0, 0.14, 'bandpass', 940 * jitter, 520, 2.0, 0.21, 0.06);
        addOsc(0, 0.12, 'triangle', 152 * jitter, 62, 0.19);
        addOsc(0, 0.09, 'sine', 305 * jitter, 170, 0.08);
        break;
      }
      case 'tier1_peripheral_glimpse': {
        primaryEndNode = addNoise(0, 0.74, 'bandpass', 1480 * jitter, 860, 3.1, 0.12, 0.24);
        addOsc(0.05, 0.56, 'sine', 218 * jitter, 196 * jitter, 0.045, 440, 3.0);
        break;
      }
      case 'watcher_blink': {
        // Quiet dry eyelid snap + faint hollow flutter for asynchronous Watcher blinks.
        addNoise(0, 0.055, 'bandpass', 2200 * jitter, 1150, 2.8, 0.055, 0.12);
        primaryEndNode = addOsc(0.01, 0.075, 'triangle', 460 * jitter, 190, 0.042, 920, 3.4);
        break;
      }
      case 'tier3_still_reader': {
        // Dry fabric rustle + hollow mannequin joint click + faint cold exhalation.
        addNoise(0, 0.42, 'bandpass', 1650 * jitter, 980, 2.4, 0.13, 0.14);
        addOsc(0.06, 0.14, 'triangle', 340 * jitter, 145, 0.11, 780, 3.2);
        primaryEndNode = addNoise(0.18, 0.72, 'bandpass', 540 * jitter, 320, 1.9, 0.08, 0.25);
        break;
      }
      case 'tier4_contact': {
        // Sudden close contact sting: low sub impact + sharp transient + cold rush.
        addOsc(0, 0.42, 'triangle', 98 * jitter, 34, 0.28);
        addOsc(0.01, 0.34, 'sawtooth', 310 * jitter, 142 * jitter, 0.14, 920, 3.2);
        primaryEndNode = addNoise(0, 0.68, 'bandpass', 1950 * jitter, 420, 1.9, 0.24, 0.05);
        break;
      }
      case 'tier4_ward_saved': {
        // Soft protective ward chime (or comic trill for Pell & Odo's Ward), no harsh flash/impact.
        if (cue.comicEffect) {
          addOsc(0, 0.16, 'triangle', 523.25 * jitter, 659.25, 0.12, 1400, 2.2);
          addOsc(0.14, 0.22, 'triangle', 659.25 * jitter, 392.0, 0.11, 1200, 2.2);
          primaryEndNode = addNoise(0.04, 0.36, 'lowpass', 780, 280, 1.0, 0.05, 0.2);
        } else {
          const gainScale = cue.contactOutcome === 'half_strength' ? 0.85 : 1.0;
          addOsc(0, 0.95, 'sine', 587.33 * jitter, 587.33, 0.095 * gainScale);
          addOsc(0.06, 1.05, 'triangle', 880 * jitter, 876, 0.045 * gainScale, 1500, 2.0);
          primaryEndNode = addNoise(0.02, 0.85, 'lowpass', 620, 240, 0.9, 0.045 * gainScale, 0.25);
        }
        break;
      }
      case 'tier2_fakeout': {
        // Rising cold draft + tense sub swell that cuts off cleanly, followed by a soft wood creak breather.
        addNoise(0, 1.06, 'bandpass', 380 * jitter, 1460, 2.6, 0.135, 0.72);
        addOsc(0.08, 0.98, 'sine', 64 * jitter, 114 * jitter, 0.115);
        addOsc(1.3, 0.62, 'sawtooth', 148 * jitter, 102 * jitter, 0.072, 580, 4.0);
        primaryEndNode = addNoise(1.34, 0.82, 'lowpass', 520, 210, 0.9, 0.055, 0.25);
        break;
      }
      case 'peak_hush': {
        // Brief pressure drop as room tone ducks into pre-Peak/Peak silence.
        addOsc(0, 0.48, 'sine', 92, 42, 0.085);
        primaryEndNode = addNoise(0, 0.54, 'lowpass', 680 * jitter, 140, 1.2, 0.08, 0.12);
        break;
      }
      case 'relief_warm': {
        // Warm, low-mid comforting hearth resonance and soft exhale as room tone recovers.
        addOsc(0, 1.65, 'sine', 196, 196, 0.055);
        addOsc(0.08, 1.55, 'triangle', 293.66, 293.66, 0.03, 540, 1.8);
        primaryEndNode = addNoise(0.05, 1.65, 'lowpass', 380, 240, 0.8, 0.04, 0.35);
        break;
      }
      case 'hell_tomas': {
        // Burned Archive set piece: deep brass bell resonance + low ash surge at beat 0,
        // then quiet penitential ember whispers on subsequent Brother Tomas beats.
        if ((cue.beatIndex ?? 0) === 0) {
          addOsc(0, 1.7, 'sine', 110 * jitter, 82.4 * jitter, 0.14);
          addOsc(0.04, 1.45, 'triangle', 220 * jitter, 164.8, 0.06, 640, 2.8);
          primaryEndNode = addNoise(0, 1.65, 'bandpass', 420 * jitter, 210, 1.4, 0.13, 0.25);
        } else {
          addOsc(0, 0.65, 'sine', 164.8 * jitter, 146.8, 0.05);
          primaryEndNode = addNoise(0, 0.85, 'bandpass', 680 * jitter, 390, 2.1, 0.065, 0.22);
        }
        break;
      }
    }

    eventCount += 1;
    lastCueKind = cue.kind;

    let cleaned = false;
    let voice: DirectorVoiceHandle | null = null;

    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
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
    if (primaryEndNode) {
      primaryEndNode.onended = cleanup;
    }

    return true;
  }

  function getState(): DirectorEventsStateSnapshot {
    return {
      eventCount,
      lastCueKind,
    };
  }

  return {
    play,
    getState,
  };
}

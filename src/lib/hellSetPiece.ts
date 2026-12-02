import { getFloorProfile } from './floorProfile';

export const HELL_SET_PIECE_MIN_SESSION_SEC = 720;
export const HELL_SET_PIECE_COST = 12;
export const HELL_SET_PIECE_COOLDOWN_SEC = 480;
export const HELL_SET_PIECE_DURATION_SEC = 8.0;

export const TOMAS_HELL_LEDGER_THREAD = 'faith' as const;
export const TOMAS_HELL_LEDGER_LINE =
  'Burned Archive Vigil: Brother Tomas spoke from the charred lectern—he froze with his iron key when the lamp fell and Elara ran inward; the horned shadows are guilt wearing flame.';

export interface HellSetPieceBeat {
  index: number;
  startSec: number;
  speaker: 'Brother Tomas';
  text: string;
  subtitle: string;
}

/**
 * Spoken/whisper narrative beats for Brother Tomas's Burned Archive set piece,
 * grounded in docs/story/bible.md and data/letters/anchors.json (anc_tomas_03 / anc_tomas_04).
 */
export const TOMAS_HELL_BEATS: readonly HellSetPieceBeat[] = [
  {
    index: 0,
    startSec: 0,
    speaker: 'Brother Tomas',
    text: 'When the oil lamp tipped over the cedar lectern, I froze with my iron key in my fist.',
    subtitle:
      'Brother Tomas: "When the oil lamp tipped over the cedar lectern, I froze with my iron key in my fist."',
  },
  {
    index: 1,
    startSec: 2.0,
    speaker: 'Brother Tomas',
    text: 'Elara ran inward through the smoke to save her unsent pages while the rafters sang.',
    subtitle:
      'Brother Tomas: "Elara ran inward through the smoke to save her unsent pages while the rafters sang."',
  },
  {
    index: 2,
    startSec: 4.0,
    speaker: 'Brother Tomas',
    text: 'Do not mistake guilt for a devil; it wears horns because I gave it a name in my terror.',
    subtitle:
      'Brother Tomas: "Do not mistake guilt for a devil; it wears horns because I gave it a name in my terror."',
  },
  {
    index: 3,
    startSec: 6.0,
    speaker: 'Brother Tomas',
    text: 'Lord, keep the wick trimmed—can ash be pardoned if the fire still keeps someone warm?',
    subtitle:
      'Brother Tomas: "Lord, keep the wick trimmed—can ash be pardoned if the fire still keeps someone warm?"',
  },
];

export interface HellVisualState {
  bgHex: string;
  fogHex: string;
  fogDensity: number;
  lightScale: number;
  flameScaleMultiplier: number;
  emberPulse: number;
  rimIntensity: number;
  flickerAmplitude: number;
  shakeX: number;
  shakeZ: number;
}

const TIME_EPSILON = 1e-6;

/**
 * Strict gate for the Burned Archive set piece:
 * fires ONLY on Burn floors (`getFloorProfile(floor).rule === 'Burn'`),
 * after 12 minutes (`720s`), with >= 12 tokens, 0 cooldown, and scares enabled.
 */
export function canTriggerHellSetPiece(
  floorNumber: number,
  sessionTimeSec: number,
  tokens: number,
  hellCooldown: number,
  scareIntensity: 'off' | 'gentle' | 'full'
): boolean {
  if (scareIntensity === 'off') return false;
  if (!Number.isFinite(floorNumber)) return false;
  const profile = getFloorProfile(Math.trunc(floorNumber));
  if (profile.rule !== 'Burn') return false;
  if (sessionTimeSec + TIME_EPSILON < HELL_SET_PIECE_MIN_SESSION_SEC) return false;
  if (tokens < HELL_SET_PIECE_COST) return false;
  if (hellCooldown > TIME_EPSILON) return false;
  return true;
}

/** Returns the active Brother Tomas narrative beat for the current set-piece elapsed time. */
export function getHellSetPieceBeat(elapsedSec: number): HellSetPieceBeat {
  const t = Number.isFinite(elapsedSec) ? Math.max(0, elapsedSec) : 0;
  let active = TOMAS_HELL_BEATS[0];
  for (let i = 1; i < TOMAS_HELL_BEATS.length; i++) {
    if (t + TIME_EPSILON >= TOMAS_HELL_BEATS[i].startSec) {
      active = TOMAS_HELL_BEATS[i];
    }
  }
  return active;
}

/**
 * Computes all visual parameters for the Hell set piece.
 * When `photosensitivityMode` is true, all rapid flicker, fog oscillation,
 * flame scale jitter, and camera tremor are strictly zeroed.
 */
export function computeHellVisualState(
  timeSec: number,
  photosensitivityMode: boolean
): HellVisualState {
  if (photosensitivityMode) {
    return {
      bgHex: '#190505',
      fogHex: '#260707',
      fogDensity: 0.085,
      lightScale: 1.0,
      flameScaleMultiplier: 1.0,
      emberPulse: 0.65,
      rimIntensity: 0.65,
      flickerAmplitude: 0,
      shakeX: 0,
      shakeZ: 0,
    };
  }

  const t = Number.isFinite(timeSec) ? timeSec : 0;
  const emberPulse = 0.5 + 0.5 * (Math.sin(t * 7.2) * 0.65 + Math.sin(t * 15.8) * 0.35);
  const fogWave = Math.sin(t * 18.0) * 0.009 + Math.cos(t * 11.3) * 0.004;
  const flameWave = Math.sin(t * 13.5) * 0.14 + Math.cos(t * 21.0) * 0.06;

  return {
    bgHex: '#190505',
    fogHex: '#260707',
    fogDensity: 0.085 + fogWave,
    lightScale: 0.85 + emberPulse * 0.45,
    flameScaleMultiplier: 0.94 + flameWave,
    emberPulse,
    rimIntensity: 0.45 + emberPulse * 0.65,
    flickerAmplitude: 1.0,
    shakeX: Math.sin(t * 42.0) * 0.0065,
    shakeZ: Math.cos(t * 37.0) * 0.0065,
  };
}

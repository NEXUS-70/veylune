export type QualityPreset = 'low' | 'medium' | 'high';

export interface FireQualityConfig {
  preset: QualityPreset;
  raySteps: number;
  emberCount: number;
  smokeCount: number;
  hazeEnabled: boolean;
}

const FIRE_QUALITY_PRESETS: Record<QualityPreset, FireQualityConfig> = {
  low: {
    preset: 'low',
    raySteps: 6,
    emberCount: 40,
    smokeCount: 4,
    hazeEnabled: false,
  },
  medium: {
    preset: 'medium',
    raySteps: 10,
    emberCount: 120,
    smokeCount: 8,
    hazeEnabled: true,
  },
  high: {
    preset: 'high',
    raySteps: 14,
    emberCount: 220,
    smokeCount: 12,
    hazeEnabled: true,
  },
};

export function getFireQualityConfig(preset: QualityPreset): FireQualityConfig {
  return FIRE_QUALITY_PRESETS[preset];
}

/**
 * Layered deterministic fire noise in [0, 1] used to drive the single dynamic fire light
 * intensity and warm-to-hot color temperature shift without per-frame allocations.
 */
export function sampleFireNoise(t: number): number {
  const slow = 0.5 + 0.5 * Math.sin(t * 3.1 + Math.cos(t * 1.4) * 0.8);
  const mid = 0.5 + 0.5 * Math.sin(t * 7.9 + 1.7);
  const crackle = 0.5 + 0.5 * Math.sin(t * 16.3 + Math.sin(t * 5.2));
  return slow * 0.45 + mid * 0.35 + crackle * 0.2;
}

/** Shared FireV2 active check so room dynamic lights yield a slot within the 4-light budget. */
export function isFireV2ActiveAt(
  floorRule: string,
  floorNumber: number,
  cx: number,
  cz: number,
  hellActive: boolean
): boolean {
  return (
    hellActive ||
    floorRule === 'Burn' ||
    (floorNumber === 0 && Math.abs(cx) <= 1 && Math.abs(cz) <= 1)
  );
}

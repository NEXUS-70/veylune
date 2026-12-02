import type { QualityPreset } from './fireQuality';
import { getFloorProfile, type FloorPalette } from './floorProfile';
import { CHUNK_SIZE, WALL_HEIGHT, hash2D } from './world';

export const MAX_ATMOSPHERE_DECALS = 48;
export const MAX_LIGHT_SHAFTS = 8;
export const DUST_MOTE_COUNTS: Record<QualityPreset, number> = {
  low: 54,
  medium: 110,
  high: 180,
};

export interface DreadPostParams {
  grainOpacity: number;
  aberrationX: number;
  aberrationY: number;
}

export interface ThemeColorGrade {
  palette: FloorPalette;
  hue: number;
  saturation: number;
  brightness: number;
  contrast: number;
  shaftColorHex: string;
  dustTintHex: string;
}

export interface DecalPlacement {
  x: number;
  y: number;
  z: number;
  rotY: number;
  scaleX: number;
  scaleZ: number;
  tintHex: string;
}

export interface LightShaftPlacement {
  x: number;
  y: number;
  z: number;
  rotX: number;
  rotZ: number;
  radius: number;
  height: number;
}

const PALETTE_GRADES: Record<FloorPalette, Omit<ThemeColorGrade, 'palette'>> = {
  warm_gold: {
    hue: -0.015,
    saturation: 0.08,
    brightness: 0.01,
    contrast: 0.04,
    shaftColorHex: '#c8a564',
    dustTintHex: '#ebd4a2',
  },
  cold_teal: {
    hue: 0.06,
    saturation: -0.14,
    brightness: -0.02,
    contrast: 0.06,
    shaftColorHex: '#638b9c',
    dustTintHex: '#b7cdd4',
  },
  sickly_green: {
    hue: -0.06,
    saturation: -0.18,
    brightness: -0.025,
    contrast: 0.05,
    shaftColorHex: '#738d72',
    dustTintHex: '#c5d2ba',
  },
  ash_grey: {
    hue: 0,
    saturation: -0.26,
    brightness: -0.03,
    contrast: 0.08,
    shaftColorHex: '#8d8b96',
    dustTintHex: '#ccc8c0',
  },
  ember_red: {
    hue: 0.025,
    saturation: 0.12,
    brightness: -0.01,
    contrast: 0.08,
    shaftColorHex: '#cf6b3a',
    dustTintHex: '#f0ac7d',
  },
};

/** Scale subtle film grain and chromatic aberration smoothly with Dread and comfort presets. */
export function computeDreadPostParams(
  dread: number,
  photosensitivityMode: boolean,
  qualityPreset: QualityPreset
): DreadPostParams {
  const t = Math.max(0, Math.min(1, dread / 100));
  const curved = t * t * (3 - 2 * t);

  if (qualityPreset === 'low') {
    return {
      grainOpacity: 0.018 + curved * 0.022,
      aberrationX: 0,
      aberrationY: 0,
    };
  }

  if (photosensitivityMode) {
    return {
      grainOpacity: 0.022 + curved * 0.02,
      aberrationX: 0,
      aberrationY: 0,
    };
  }

  const presetScale = qualityPreset === 'high' ? 1.0 : 0.8;
  const grainOpacity = (0.028 + curved * 0.046) * (0.85 + 0.15 * presetScale);
  const offset = (0.00012 + curved * 0.00135) * presetScale;
  return {
    grainOpacity,
    aberrationX: offset,
    aberrationY: offset * 0.58,
  };
}

/** Return subtle per-theme grading parameters driven deterministically by floor profile. */
export function getThemeColorGrade(floorNumber: number): ThemeColorGrade {
  const profile = getFloorProfile(floorNumber);
  const base = PALETTE_GRADES[profile.palette];
  return {
    palette: profile.palette,
    hue: base.hue,
    saturation: profile.rule === 'Dark' ? base.saturation - 0.06 : base.saturation,
    brightness: profile.rule === 'Dark' ? base.brightness - 0.015 : base.brightness,
    contrast: base.contrast,
    shaftColorHex: base.shaftColorHex,
    dustTintHex: base.dustTintHex,
  };
}

/** Deterministic floor decal spots (cracks, damp stains, wax drips, burn scorch) around active rooms. */
export function getFloorDecalPlacements(
  centerCx: number,
  centerCz: number,
  floorNumber: number
): DecalPlacement[] {
  const profile = getFloorProfile(floorNumber);
  const isBurn = profile.rule === 'Burn';
  const isFlood = profile.rule === 'Flood';
  const baseY = floorNumber * WALL_HEIGHT + 0.012;
  const out: DecalPlacement[] = [];

  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (out.length >= MAX_ATMOSPHERE_DECALS) break;
      const cx = centerCx + dx;
      const cz = centerCz + dz;
      const perRoom = 5;
      for (let i = 0; i < perRoom && out.length < MAX_ATMOSPHERE_DECALS; i++) {
        const rx = hash2D(cx * 31 + floorNumber * 7 + i * 3, cz * 17 - i * 5) - 0.5;
        const rz = hash2D(cx * 19 - i * 11, cz * 29 + floorNumber * 13 + i * 7) - 0.5;
        const kindSeed = hash2D(cx + i * 23, cz - floorNumber + i * 41);
        const angle = kindSeed * Math.PI * 2;
        const size = 0.75 + hash2D(cx * 7 + i, cz * 11 - i) * 1.35;

        let tintHex = '#100c14';
        if (isBurn && kindSeed < 0.55) tintHex = '#0b0605';
        else if (isFlood && kindSeed < 0.5) tintHex = '#0a1c22';
        else if (kindSeed > 0.72) tintHex = '#6e5e46'; // dried wax & dust pale smear
        else if (kindSeed > 0.45) tintHex = '#15121c'; // dark ink / water stain

        out.push({
          x: cx * CHUNK_SIZE + rx * (CHUNK_SIZE - 4.5),
          y: baseY,
          z: cz * CHUNK_SIZE + rz * (CHUNK_SIZE - 4.5),
          rotY: angle,
          scaleX: size,
          scaleZ: size * (0.72 + (i % 3) * 0.2),
          tintHex,
        });
      }
    }
  }

  return out;
}

/** Deterministic diagonal light shaft placements in central/cardinal nave voids. */
export function getLightShaftPlacements(
  centerCx: number,
  centerCz: number,
  floorNumber: number
): LightShaftPlacement[] {
  const baseY = floorNumber * WALL_HEIGHT;
  const out: LightShaftPlacement[] = [];
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (out.length >= MAX_LIGHT_SHAFTS) break;
      const cx = centerCx + dx;
      const cz = centerCz + dz;
      const roll = hash2D(cx * 13 + floorNumber * 5, cz * 37 - floorNumber * 3);
      if (dx === 0 && dz === 0 ? false : roll > 0.52) continue;

      out.push({
        x: cx * CHUNK_SIZE + (roll - 0.5) * 4.2,
        y: baseY + WALL_HEIGHT * 0.52,
        z: cz * CHUNK_SIZE + ((roll * 7) % 1 - 0.5) * 4.2,
        rotX: 0.24,
        rotZ: (roll - 0.5) * 0.34,
        radius: 1.55 + (roll % 0.4) * 1.1,
        height: WALL_HEIGHT * 0.94,
      });
    }
  }
  return out;
}

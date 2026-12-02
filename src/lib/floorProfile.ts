import type { RoomToneType } from '../audio/roomTone';
import type { LetterThread } from './letterSchema';
import { WORLD_SEED } from './world';

export const FLOOR_THEMES = [
  'Reading Rooms',
  'Grand Nave',
  'Labyrinth Stacks',
  'Whisper Gallery',
  'Map Room',
  'Scriptorium',
  'Flooded Stacks',
  'Burned Archive',
  'Clockwork Floor',
  'Chapel of Pages',
  "Children's Reading Room",
  'Mirror Hall',
  'Floor of Unsent Letters',
  'Floor of Silence',
  'Greenhouse of Roots',
  'Ice Stacks',
  'Observatory',
  'Cellar of Barrels and Ink',
  "Dollmaker's Floor",
  'Floor of Sleepers',
  'Bell Tower',
  'Catalogue Maze',
  'Hushed Floor',
  'Mirror of Floor 0',
] as const;

export type FloorTheme = (typeof FLOOR_THEMES)[number];

export const FLOOR_RULES = [
  'none',
  'Silence',
  'Dark',
  'Flood',
  'Clock',
  'Mirror',
  'Burn',
  'Hush',
] as const;

export type FloorRule = (typeof FLOOR_RULES)[number];

export const LAYOUT_GRAMMARS = [
  'nave_heavy',
  'labyrinth',
  'ring_well',
  'grid_cells',
  'enormous_room',
] as const;

export type LayoutGrammar = (typeof LAYOUT_GRAMMARS)[number];

export const FLOOR_PALETTES = [
  'warm_gold',
  'cold_teal',
  'sickly_green',
  'ash_grey',
  'ember_red',
] as const;

export type FloorPalette = (typeof FLOOR_PALETTES)[number];

export interface PaletteColors {
  name: FloorPalette;
  ambientHex: string;
  fogHex: string;
  lightHex: string;
  accentHex: string;
  floorHex: string;
}

export interface PropKit {
  primary: string;
  secondary: string;
  hazardProp: string;
  lightingMode: 'sconces_and_chandeliers' | 'candles_only' | 'sparse_amber' | 'ember_glow';
}

export interface ScareProfile {
  maxTier: 1 | 2 | 3 | 4;
  allowStillReaders: boolean;
  allowHangers: boolean;
  allowWatchers: boolean;
  allowHorned: boolean;
  allowInkThings: boolean;
  dreadBaseline: number;
}

export interface FloorProfile {
  floor: number;
  depth: number;
  direction: 'origin' | 'up' | 'down';
  landmarkKind: 'origin' | 'seventh' | 'thirteenth' | 'none';
  theme: FloorTheme;
  rule: FloorRule;
  grammar: LayoutGrammar;
  palette: FloorPalette;
  colors: PaletteColors;
  propKit: PropKit;
  scareProfile: ScareProfile;
  threads: LetterThread[];
  roomTone: RoomToneType;
  hazards: string[];
  letterRarityMultiplier: number;
  wardPowerMultiplier: number;
}

const PALETTE_SWATCHES: Record<FloorPalette, PaletteColors> = {
  warm_gold: {
    name: 'warm_gold',
    ambientHex: '#46385c',
    fogHex: '#07050c',
    lightHex: '#cca252',
    accentHex: '#d4b468',
    floorHex: '#231e2a',
  },
  cold_teal: {
    name: 'cold_teal',
    ambientHex: '#1f3640',
    fogHex: '#040a0e',
    lightHex: '#7eb7c4',
    accentHex: '#5b8a99',
    floorHex: '#162128',
  },
  sickly_green: {
    name: 'sickly_green',
    ambientHex: '#253322',
    fogHex: '#050805',
    lightHex: '#94b572',
    accentHex: '#6f8f54',
    floorHex: '#192218',
  },
  ash_grey: {
    name: 'ash_grey',
    ambientHex: '#2f2d33',
    fogHex: '#08070a',
    lightHex: '#b8b2a8',
    accentHex: '#847e78',
    floorHex: '#1c1b1e',
  },
  ember_red: {
    name: 'ember_red',
    ambientHex: '#3b1b16',
    fogHex: '#0d0404',
    lightHex: '#e07a48',
    accentHex: '#b84928',
    floorHex: '#211110',
  },
};

const UPWARD_THEMES: FloorTheme[] = [
  'Reading Rooms',
  'Grand Nave',
  'Whisper Gallery',
  'Map Room',
  'Scriptorium',
  'Chapel of Pages',
  "Children's Reading Room",
  'Mirror Hall',
  'Floor of Unsent Letters',
  'Greenhouse of Roots',
  'Observatory',
  'Bell Tower',
];

const DOWNWARD_THEMES: FloorTheme[] = [
  'Labyrinth Stacks',
  'Flooded Stacks',
  'Burned Archive',
  'Clockwork Floor',
  'Floor of Silence',
  'Ice Stacks',
  'Cellar of Barrels and Ink',
  "Dollmaker's Floor",
  'Floor of Sleepers',
  'Catalogue Maze',
  'Hushed Floor',
  'Mirror of Floor 0',
];

function hashFloor(floor: number, salt: number): number {
  let h = (2166136261 ^ Math.imul(floor + 1024, 0x9e3779b1) ^ Math.imul(salt + 17, 0x85ebca6b)) >>> 0;
  for (let i = 0; i < WORLD_SEED.length; i++) {
    h ^= WORLD_SEED.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

function pick<T>(arr: readonly T[], floor: number, salt: number): T {
  return arr[Math.floor(hashFloor(floor, salt) * arr.length) % arr.length];
}

export function getFloorProfile(floorInput: number): FloorProfile {
  const floor = Math.trunc(floorInput);
  const depth = Math.abs(floor);

  if (floor === 0) {
    return {
      floor: 0,
      depth: 0,
      direction: 'origin',
      landmarkKind: 'origin',
      theme: 'Grand Nave',
      rule: 'none',
      grammar: 'nave_heavy',
      palette: 'warm_gold',
      colors: PALETTE_SWATCHES.warm_gold,
      propKit: {
        primary: 'oak_desks_and_tall_shelves',
        secondary: 'brass_candelabras',
        hazardProp: 'shattered_glass',
        lightingMode: 'sconces_and_chandeliers',
      },
      scareProfile: {
        maxTier: 2,
        allowStillReaders: false,
        allowHangers: false,
        allowWatchers: true,
        allowHorned: false,
        allowInkThings: false,
        dreadBaseline: 0,
      },
      threads: ['love', 'friendship', 'archive'],
      roomTone: 'nave',
      hazards: [],
      letterRarityMultiplier: 1,
      wardPowerMultiplier: 1,
    };
  }

  const direction = floor > 0 ? 'up' : 'down';
  const landmarkKind =
    depth % 13 === 0 ? 'thirteenth' : depth % 7 === 0 ? 'seventh' : 'none';

  // Fixed landmark signatures on every 7th / 13th floor
  let theme: FloorTheme;
  if (floor === -7) {
    theme = 'Burned Archive';
  } else if (floor === 7) {
    theme = 'Clockwork Floor';
  } else if (landmarkKind === 'seventh') {
    theme = direction === 'up' ? 'Chapel of Pages' : 'Burned Archive';
  } else {
    const pool = direction === 'up' ? UPWARD_THEMES : DOWNWARD_THEMES;
    const baseSeed = Math.floor(hashFloor(direction === 'up' ? 1 : -1, 11) * pool.length);
    const idx = (baseSeed + (depth - 1) * 5) % pool.length;
    theme = pool[idx];
  }

  // Rule mapped cleanly from landmark / theme first, then seeded fallback
  let rule: FloorRule;
  if (theme === 'Burned Archive') {
    rule = 'Burn';
  } else if (theme === 'Clockwork Floor' || theme === 'Bell Tower') {
    rule = 'Clock';
  } else if (theme === 'Flooded Stacks' || theme === 'Cellar of Barrels and Ink') {
    rule = 'Flood';
  } else if (theme === 'Floor of Silence') {
    rule = 'Silence';
  } else if (theme === 'Mirror Hall' || theme === 'Mirror of Floor 0') {
    rule = 'Mirror';
  } else if (theme === 'Hushed Floor') {
    rule = 'Hush';
  } else {
    const activeRules: readonly FloorRule[] =
      direction === 'up'
        ? ['none', 'Clock', 'Silence', 'Mirror', 'Hush']
        : ['Dark', 'Silence', 'Flood', 'Clock', 'Burn', 'Hush'];
    rule = pick(activeRules, floor, 23);
  }

  const grammar = pick(LAYOUT_GRAMMARS, floor, 37);

  let palette: FloorPalette;
  if (rule === 'Burn' || (floor <= -6 && hashFloor(floor, 41) > 0.35)) {
    palette = 'ember_red';
  } else if (direction === 'up') {
    palette = pick(['warm_gold', 'ash_grey', 'warm_gold'] as const, floor, 43);
  } else {
    palette = pick(['cold_teal', 'sickly_green', 'ash_grey', 'ember_red'] as const, floor, 47);
  }

  const lightingMode: PropKit['lightingMode'] =
    rule === 'Dark'
      ? 'candles_only'
      : rule === 'Burn'
        ? 'ember_glow'
        : direction === 'down'
          ? 'sparse_amber'
          : 'sconces_and_chandeliers';

  const propKit: PropKit = {
    primary:
      direction === 'up'
        ? pick(['warm_oak_desks', 'map_tables', 'gallery_banisters'] as const, floor, 53)
        : pick(['damp_iron_stacks', 'barred_alcoves', 'charred_lecterns'] as const, floor, 59),
    secondary:
      theme === 'Clockwork Floor'
        ? 'brass_pendulums_and_gears'
        : rule === 'Flood'
          ? 'floating_pages_and_puddles'
          : rule === 'Burn'
            ? 'smoldering_embers'
            : 'wax_tallow_clusters',
    hazardProp:
      rule === 'Flood'
        ? 'ankle_water'
        : rule === 'Burn'
          ? 'charred_beams'
          : 'low_arches_and_glass',
    lightingMode,
  };

  const dreadBaseline = Math.min(25, depth * 2);
  const scareProfile: ScareProfile = {
    maxTier: depth >= 4 ? 4 : depth >= 2 ? 3 : 2,
    allowStillReaders: depth >= 2 || rule === 'Silence',
    allowHangers: direction === 'down' && depth >= 2,
    allowWatchers: true,
    allowHorned: rule === 'Burn' || palette === 'ember_red',
    allowInkThings: theme === 'Cellar of Barrels and Ink' || theme === 'Scriptorium' || depth >= 3,
    dreadBaseline,
  };

  const threads: LetterThread[] =
    direction === 'up'
      ? [
          pick(['love', 'friendship', 'family'] as const, floor, 61),
          pick(['archive', 'general', 'faith'] as const, floor, 67),
        ]
      : [
          pick(['grief', 'betrayal', 'faith'] as const, floor, 71),
          pick(['archive', 'love'] as const, floor, 73),
        ];

  const roomTone: RoomToneType =
    grammar === 'labyrinth' || theme.includes('Stacks')
      ? 'stacks'
      : grammar === 'ring_well' || theme.includes('Gallery')
        ? 'gallery'
        : direction === 'down' && rule === 'Dark'
          ? 'study'
          : 'nave';

  const hazards: string[] = [];
  if (rule === 'Silence') hazards.push('sprinting_triggers_haunt');
  if (rule === 'Dark') hazards.push('no_standing_lights');
  if (rule === 'Flood') hazards.push('slow_wade_15pct');
  if (rule === 'Burn') hazards.push('ember_heat_haze');
  if (rule === 'Clock') hazards.push('timed_chime_windows');

  return {
    floor,
    depth,
    direction,
    landmarkKind,
    theme,
    rule,
    grammar,
    palette,
    colors: PALETTE_SWATCHES[palette],
    propKit,
    scareProfile,
    threads,
    roomTone,
    hazards,
    letterRarityMultiplier: Math.max(0.35, 1 - depth * 0.045),
    wardPowerMultiplier: 1 + Math.min(1.0, depth * 0.08),
  };
}

/** Human-readable multi-field summary printable for any floor number. */
export function formatFloorProfile(profile: FloorProfile): string {
  const landmark = profile.landmarkKind !== 'none' ? ` [${profile.landmarkKind}]` : '';
  return [
    `Floor ${profile.floor >= 0 ? `+${profile.floor}` : profile.floor}${landmark}`,
    `Theme: ${profile.theme}`,
    `Rule: ${profile.rule}`,
    `Grammar: ${profile.grammar}`,
    `Palette: ${profile.palette}`,
    `Props: ${profile.propKit.primary} + ${profile.propKit.secondary} (${profile.propKit.lightingMode})`,
    `Scares: Tier<=T${profile.scareProfile.maxTier}, baseline=${profile.scareProfile.dreadBaseline}`,
    `Threads: ${profile.threads.join(', ')}`,
  ].join(' | ');
}

export function getFloorSummaryTag(floor: number): string {
  const p = getFloorProfile(floor);
  return `${p.theme} · ${p.rule} · ${p.palette}`;
}

/**
 * Resolves whether a static room light (`chandelier`, `sconce`, `desk`, `candelabra`)
 * is currently extinguished, accounting for `'Dark'` floors where lights begin snuffed.
 */
export function isStandingLightOffByFloorRule(
  lightId: string,
  floor: number,
  extinguishedLights: Record<string, boolean | undefined>
): boolean {
  const explicit = extinguishedLights[lightId];
  if (explicit !== undefined) return explicit;
  return getFloorProfile(floor).rule === 'Dark';
}

import { WELL_HALF_EXTENT, getRoomVerticalFeatures, isWellColumn, overlapsVerticalBay } from './stairs';
import { getFloorProfile } from './floorProfile';

export const WORLD_SEED = 'VEYLUNE_NOCTURNE_V6';
export const CHUNK_SIZE = 18;
export const WALL_HEIGHT = 9.2;
export const PLAYER_STAND_HEIGHT = 1.8;
export const PLAYER_CROUCH_HEIGHT = 1.12;
export const LOW_ARCH_CLEARANCE = 1.26;

export type RoomArchetype =
  | 'grand_nave'
  | 'rotunda_parlor'
  | 'labyrinth_stacks'
  | 'whisper_gallery'
  | 'twilight_study';

export type SurfaceKind = 'stone' | 'wood' | 'rug' | 'glass';

export interface WoodFloorZone {
  x: number;
  z: number;
  width: number;
  depth: number;
}

export interface GlassShard {
  dx: number;
  dz: number;
  rotY: number;
  scaleX: number;
  scaleZ: number;
}

export interface GlassPatch {
  x: number;
  z: number;
  radius: number;
  shards: GlassShard[];
}

export type DrawerItemKind =
  | 'empty'
  | 'scroll'
  | 'key'
  | 'watch'
  | 'ink_bottle'
  | 'candle_stub'
  | 'journal'
  | 'spectacles'
  | 'mini_skull';

export interface ColliderBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY?: number;
  maxY?: number;
}

export interface ChairPlacement {
  id: string;
  localX: number;
  localZ: number;
  rotY: number;
  worldX: number;
  worldZ: number;
  lookX: number;
  lookZ: number;
  broken: boolean;
}

export interface ShelfPlacement {
  id: string;
  localX: number;
  localZ: number;
  rotY: number;
  tiltZ: number;
}

export interface DeskPlacement {
  id: string;
  localX: number;
  localZ: number;
  rotY: number;
  drawerItems: DrawerItemKind[];
  hasSkullCandle: boolean;
}

export interface LooseFloorBook {
  id: string;
  x: number;
  z: number;
  rotY: number;
  color: string;
}

export interface RubbleChunk {
  x: number;
  z: number;
  scale: number;
  rotY: number;
}

export interface HangingChain {
  start: [number, number, number];
  end: [number, number, number];
  sag: number;
  links: number;
}

export interface SkullPlacement {
  x: number;
  y: number;
  z: number;
  rotY: number;
  scale: number;
  withCandle: boolean;
  lightId?: string;
}

export interface ChunkLayout {
  cx: number;
  floor: number;
  cz: number;
  worldX: number;
  worldY: number;
  worldZ: number;
  archetype: RoomArchetype;
  hasNorthArch: boolean;
  hasWestArch: boolean;
  hasLowNorthBeam: boolean;
  hasLowWestBeam: boolean;
  hasChandelier: boolean;
  hasBalcony: boolean;
  hasCobwebs: boolean;
  northPaintingIdx: number;
  westPaintingIdx: number;
  desks: DeskPlacement[];
  chairs: ChairPlacement[];
  shelves: ShelfPlacement[];
  candelabras: Array<{ id: string; x: number; z: number }>;
  bookStacks: Array<{ x: number; z: number; rotY: number; count: number }>;
  looseBooks: LooseFloorBook[];
  rubble: RubbleChunk[];
  chains: HangingChain[];
  skulls: SkullPlacement[];
  woodZones: WoodFloorZone[];
  glassPatches: GlassPatch[];
  colliders: ColliderBox[];
  roomLightIds: string[];
}

export function floorToBaseY(floor: number): number {
  return floor * WALL_HEIGHT;
}

export function yToFloor(y: number): number {
  return Math.floor((y + 0.01) / WALL_HEIGHT);
}

export function getChunkCoords(x: number, y: number, z: number) {
  return {
    cx: Math.floor((x + CHUNK_SIZE / 2) / CHUNK_SIZE),
    cy: yToFloor(y),
    cz: Math.floor((z + CHUNK_SIZE / 2) / CHUNK_SIZE),
  };
}

export function hash2D(cx: number, cz: number, salt = 0, floor = 0): number {
  let h =
    2166136261 ^
    (cx * 374761393) ^
    (cz * 668265263) ^
    (salt * 1442695041) ^
    (floor * 1640531527);
  for (let i = 0; i < WORLD_SEED.length; i++) {
    h ^= WORLD_SEED.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
}
const hash2DAtFloor = hash2D;

const DRAWER_LOOT_POOL: DrawerItemKind[] = [
  'empty',
  'scroll',
  'key',
  'watch',
  'ink_bottle',
  'candle_stub',
  'journal',
  'spectacles',
  'mini_skull',
];

const LOOSE_BOOK_COLORS = ['#18151d', '#2b1c38', '#8a713c', '#cfc4ae', '#1f1826'];

export const LAYOUT_CACHE_MAX_ROOMS = 64;
const layoutCache = new Map<string, ChunkLayout>();

/** Returns the number of cached room layouts (used by F3 debug overlay). */
export function getLayoutCacheSize(): number {
  return layoutCache.size;
}

/** Clears the LRU room layout cache (used for reload/memory tests). */
export function clearLayoutCache(): void {
  layoutCache.clear();
}

export function getChunkLayout(cx: number, cz: number, floor = 0): ChunkLayout {
  const key = floor === 0 ? `${cx}_${cz}` : `${cx}_f${floor}_${cz}`;
  const cached = layoutCache.get(key);
  if (cached) {
    layoutCache.delete(key);
    layoutCache.set(key, cached);
    return cached;
  }

  const hash2D = (hx: number, hz: number, salt = 0) => hash2DAtFloor(hx, hz, salt, floor);
  const worldX = cx * CHUNK_SIZE;
  const worldY = floor * WALL_HEIGHT;
  const worldZ = cz * CHUNK_SIZE;

  const r1 = hash2D(cx, cz, 1);
  const r2 = hash2D(cx, cz, 2);
  const r3 = hash2D(cx, cz, 3);
  const r4 = hash2D(cx, cz, 4);

  let archetype: RoomArchetype;
  if (cx === 0 && cz === 0 && floor === 0) {
    archetype = 'grand_nave';
  } else if (floor !== 0) {
    const grammar = getFloorProfile(floor).grammar;
    if (grammar === 'labyrinth') {
      archetype = r1 < 0.8 ? 'labyrinth_stacks' : 'whisper_gallery';
    } else if (grammar === 'ring_well') {
      archetype = r1 < 0.5 ? 'rotunda_parlor' : 'whisper_gallery';
    } else if (grammar === 'grid_cells') {
      archetype = r1 < 0.55 ? 'twilight_study' : 'labyrinth_stacks';
    } else if (grammar === 'enormous_room') {
      archetype = r1 < 0.7 ? 'grand_nave' : 'rotunda_parlor';
    } else {
      archetype = r1 < 0.6 ? 'grand_nave' : 'twilight_study';
    }
  } else if (r1 < 0.24) {
    archetype = 'grand_nave';
  } else if (r1 < 0.44) {
    archetype = 'rotunda_parlor';
  } else if (r1 < 0.66) {
    archetype = 'labyrinth_stacks';
  } else if (r1 < 0.84) {
    archetype = 'whisper_gallery';
  } else {
    archetype = 'twilight_study';
  }

  const hasNorthArch = (cx === 0 && cz === 0) || r3 > 0.3;
  const hasWestArch = (cx === 0 && cz === 0) || r4 > 0.3;
  const hasLowNorthBeam = hasNorthArch && !(cx === 0 && cz === 0) && hash2D(cx, cz, 81) > 0.72;
  const hasLowWestBeam =
    hasWestArch && ((cx === 0 && cz === 0) || hash2D(cx, cz, 82) > 0.72);
  const isWell = isWellColumn(cx, cz);
  const hasChandelier =
    !isWell &&
    (archetype === 'grand_nave' ||
      archetype === 'rotunda_parlor' ||
      (archetype === 'twilight_study' && r2 > 0.22) ||
      r2 > 0.55);
  const hasBalcony =
    archetype === 'grand_nave' || archetype === 'whisper_gallery' || (cx === 0 && cz === 0);
  const hasCobwebs = hash2D(cx, cz, 9) > 0.18;

  const northPaintingIdx = Math.floor(hash2D(cx, cz, 91) * 6);
  const westPaintingIdx = Math.floor(hash2D(cx, cz, 92) * 6);

  const desks: DeskPlacement[] = [];
  const chairs: ChairPlacement[] = [];
  const shelves: ShelfPlacement[] = [];
  const candelabras: Array<{ id: string; x: number; z: number }> = [];
  const colliders: ColliderBox[] = [];
  const roomLightIds: string[] = [];
  const pad = 0.44;

  if (hasChandelier) roomLightIds.push(`${key}_chandelier`);
  if (hasNorthArch) roomLightIds.push(`${key}_sconce_n`);
  if (hasWestArch) roomLightIds.push(`${key}_sconce_w`);

  const addChair = (idx: number, lx: number, lz: number, rotY: number, allowBroken = true) => {
    if (overlapsVerticalBay(cx, floor, cz, lx, lz, 0.5)) return;
    const wx = worldX + lx;
    const wz = worldZ + lz;
    const broken =
      allowBroken && !(cx === 0 && cz === 0 && idx === 0) && hash2D(cx, cz, 200 + idx) > 0.8;
    chairs.push({
      id: `${key}_chair_${idx}`,
      localX: lx,
      localZ: lz,
      rotY,
      worldX: wx,
      worldZ: wz,
      lookX: wx + Math.sin(rotY) * 2.5,
      lookZ: wz + Math.cos(rotY) * 2.5,
      broken,
    });
  };

  const addShelf = (idx: number, lx: number, lz: number, rotY: number) => {
    const isRotated = Math.abs(Math.sin(rotY)) > 0.5;
    const hw = isRotated ? 1.38 : 0.4;
    const hd = isRotated ? 0.4 : 1.38;
    if (overlapsVerticalBay(cx, floor, cz, lx, lz, Math.max(hw, hd) + 0.3)) return;
    const tiltSeed = hash2D(cx, cz, 300 + idx);
    const tiltZ = tiltSeed > 0.86 ? (tiltSeed > 0.93 ? 0.028 : -0.025) : 0;
    shelves.push({ id: `${key}_shelf_${idx}`, localX: lx, localZ: lz, rotY, tiltZ });
    colliders.push({
      minX: worldX + lx - hw - pad,
      maxX: worldX + lx + hw + pad,
      minZ: worldZ + lz - hd - pad,
      maxZ: worldZ + lz + hd + pad,
      minY: 0,
      maxY: 5.0,
    });
  };

  const addDesk = (idx: number, lx: number, lz: number, rotY: number) => {
    const isRotated = Math.abs(Math.sin(rotY)) > 0.5;
    const hw = isRotated ? 0.66 : 1.26;
    const hd = isRotated ? 1.26 : 0.66;
    if (overlapsVerticalBay(cx, floor, cz, lx, lz, Math.max(hw, hd) + 0.3)) return;
    const drawerItems: DrawerItemKind[] = [];
    for (let d = 0; d < 6; d++) {
      const h = hash2D(cx, cz, 400 + idx * 10 + d);
      if (cx === 0 && cz === 0 && idx === 0) {
        drawerItems.push(DRAWER_LOOT_POOL[1 + (d % (DRAWER_LOOT_POOL.length - 1))]);
      } else if (h < 0.2) {
        drawerItems.push('empty');
      } else {
        const pick = 1 + Math.floor(((h - 0.2) / 0.8) * (DRAWER_LOOT_POOL.length - 1));
        drawerItems.push(DRAWER_LOOT_POOL[Math.min(DRAWER_LOOT_POOL.length - 1, pick)]);
      }
    }
    const deskId = `${key}_desk_${idx}`;
    const hasSkullCandle = (cx === 0 && cz === 0 && idx === 0) || hash2D(cx, cz, 450 + idx) > 0.52;
    desks.push({ id: deskId, localX: lx, localZ: lz, rotY, drawerItems, hasSkullCandle });
    roomLightIds.push(`${deskId}_candles`);

    colliders.push({
      minX: worldX + lx - hw - pad,
      maxX: worldX + lx + hw + pad,
      minZ: worldZ + lz - hd - pad,
      maxZ: worldZ + lz + hd + pad,
      minY: 0,
      maxY: 0.94,
    });
  };

  const addCandelabra = (idx: number, x: number, z: number) => {
    if (overlapsVerticalBay(cx, floor, cz, x, z, 0.4)) return;
    const id = `${key}_cand_${idx}`;
    candelabras.push({ id, x, z });
    roomLightIds.push(id);
  };

  // Structural corner piers
  const corner = 7.45;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const px = worldX + sx * corner;
      const pz = worldZ + sz * corner;
      colliders.push({
        minX: px - 0.72 - pad,
        maxX: px + 0.72 + pad,
        minZ: pz - 0.72 - pad,
        maxZ: pz + 0.72 + pad,
      });
    }
  }

  // Arched dividing walls
  const half = CHUNK_SIZE / 2;
  if (hasNorthArch) {
    const wz = worldZ - half;
    colliders.push(
      { minX: worldX - half, maxX: worldX - 2.6 + pad, minZ: wz - 0.3 - pad, maxZ: wz + 0.3 + pad },
      { minX: worldX + 2.6 - pad, maxX: worldX + half, minZ: wz - 0.3 - pad, maxZ: wz + 0.3 + pad }
    );
    if (hasLowNorthBeam) {
      colliders.push({
        minX: worldX - 2.6,
        maxX: worldX + 2.6,
        minZ: wz - 0.32 - pad,
        maxZ: wz + 0.32 + pad,
        minY: LOW_ARCH_CLEARANCE,
        maxY: 2.08,
      });
    }
  }
  if (hasWestArch) {
    const wx = worldX - half;
    colliders.push(
      { minX: wx - 0.3 - pad, maxX: wx + 0.3 + pad, minZ: worldZ - half, maxZ: worldZ - 2.6 + pad },
      { minX: wx - 0.3 - pad, maxX: wx + 0.3 + pad, minZ: worldZ + 2.6 - pad, maxZ: worldZ + half }
    );
    if (hasLowWestBeam) {
      colliders.push({
        minX: wx - 0.32 - pad,
        maxX: wx + 0.32 + pad,
        minZ: worldZ - 2.6,
        maxZ: worldZ + 2.6,
        minY: LOW_ARCH_CLEARANCE,
        maxY: 2.08,
      });
    }
  }

  // Richer, fuller room layouts so no room feels bare
  if (archetype === 'grand_nave') {
    addDesk(0, 0, -0.4, 0);
    addChair(0, 0, 1.05, Math.PI, false);
    addChair(1, -4.4, -4.4, 0.75, true);
    addChair(2, 4.4, 4.4, -2.35, true);
    addShelf(0, -6.0, -3.5, 0);
    addShelf(1, -6.0, 3.5, 0);
    addShelf(2, 6.0, -3.5, 0);
    addShelf(3, 6.0, 3.5, 0);
    addCandelabra(0, -5.0, -5.6);
    addCandelabra(1, 5.0, 5.6);
  } else if (archetype === 'rotunda_parlor') {
    addDesk(0, 0, 0, Math.PI / 4);
    addChair(0, -2.3, -2.3, 0.78, false);
    addChair(1, 2.3, -2.3, -0.78);
    addChair(2, 2.3, 2.3, -2.35);
    addChair(3, -2.3, 2.3, 2.35);
    addShelf(0, -5.6, -5.0, Math.PI / 4);
    addShelf(1, 5.6, -5.0, -Math.PI / 4);
    addShelf(2, 5.6, 5.0, Math.PI / 4);
    addShelf(3, -5.6, 5.0, -Math.PI / 4);
    addCandelabra(0, 0, -4.4);
    addCandelabra(1, 0, 4.4);
  } else if (archetype === 'labyrinth_stacks') {
    addShelf(0, -4.5, -4.0, 0);
    addShelf(1, -4.5, 4.0, 0);
    addShelf(2, 4.5, -4.0, 0);
    addShelf(3, 4.5, 4.0, 0);
    addShelf(4, -3.8, -5.8, Math.PI / 2);
    addShelf(5, 3.8, 5.8, Math.PI / 2);
    addDesk(0, 0, 0, r2 > 0.5 ? Math.PI / 2 : 0);
    addChair(0, r2 > 0.5 ? 1.45 : 0, r2 > 0.5 ? 0 : 1.45, r2 > 0.5 ? -Math.PI / 2 : Math.PI, false);
    addCandelabra(0, -2.2, -2.5);
  } else if (archetype === 'whisper_gallery') {
    addShelf(0, -6.1, -3.2, 0);
    addShelf(1, -6.1, 3.2, 0);
    addShelf(2, 6.1, -3.2, 0);
    addShelf(3, 6.1, 3.2, 0);
    addDesk(0, -3.5, -4.0, Math.PI / 2);
    addChair(0, -2.1, -4.0, -Math.PI / 2, false);
    addChair(1, 4.0, 4.0, -2.35, true);
    addCandelabra(0, -4.6, 4.6);
    addCandelabra(1, 4.6, -4.6);
  } else {
    addDesk(0, -3.2, -2.6, 0.2);
    addChair(0, -3.0, -1.2, Math.PI + 0.2, false);
    addDesk(1, 3.4, 2.8, -2.9);
    addChair(1, 3.2, 1.4, 0.2, true);
    addShelf(0, -6.0, 3.4, 0);
    addShelf(1, 6.0, -3.4, 0);
    addShelf(2, 3.8, -6.0, Math.PI / 2);
    addShelf(3, -3.8, 6.0, Math.PI / 2);
    addCandelabra(0, 0, 0);
  }

  // Railing colliders around open Well shaft so player can peer over safely without falling in
  if (isWell) {
    const rWall = WELL_HALF_EXTENT + 0.14;
    colliders.push(
      { minX: worldX - rWall, maxX: worldX + rWall, minZ: worldZ - rWall, maxZ: worldZ - WELL_HALF_EXTENT + 0.15, minY: 0, maxY: 1.25 },
      { minX: worldX - rWall, maxX: worldX + rWall, minZ: worldZ + WELL_HALF_EXTENT - 0.15, maxZ: worldZ + rWall, minY: 0, maxY: 1.25 },
      { minX: worldX - rWall, maxX: worldX - WELL_HALF_EXTENT + 0.15, minZ: worldZ - rWall, maxZ: worldZ + rWall, minY: 0, maxY: 1.25 },
      { minX: worldX + WELL_HALF_EXTENT - 0.15, maxX: worldX + rWall, minZ: worldZ - rWall, maxZ: worldZ + rWall, minY: 0, maxY: 1.25 }
    );
  }

  // Book stacks
  const bookStacks: Array<{ x: number; z: number; rotY: number; count: number }> = [];
  const stackAnchors: Array<[number, number]> = [
    [-5.5, -5.7],
    [5.6, -5.5],
    [-5.4, 5.6],
    [5.5, 5.4],
    [-2.5, 3.3],
    [2.6, -3.2],
  ];
  const stackCount = 3 + Math.floor(hash2D(cx, cz, 33) * 3);
  for (let i = 0; i < stackCount; i++) {
    const [ax, az] = stackAnchors[i % stackAnchors.length];
    const sx = ax + (hash2D(cx, cz, 40 + i) - 0.5) * 0.55;
    const sz = az + (hash2D(cx, cz, 50 + i) - 0.5) * 0.55;
    if (isWell && Math.abs(sx) <= WELL_HALF_EXTENT + 0.3 && Math.abs(sz) <= WELL_HALF_EXTENT + 0.3) continue;
    bookStacks.push({
      x: sx,
      z: sz,
      rotY: hash2D(cx, cz, 60 + i) * Math.PI * 2,
      count: 3 + Math.floor(hash2D(cx, cz, 70 + i) * 5),
    });
  }

  // Physical kickable floor books
  const looseBooks: LooseFloorBook[] = [];
  const looseCount = 4 + Math.floor(hash2D(cx, cz, 88) * 3);
  for (let i = 0; i < looseCount; i++) {
    const lx = (hash2D(cx, cz, 510 + i) - 0.5) * 9.5;
    const lz = (hash2D(cx, cz, 530 + i) - 0.5) * 9.5;
    if (isWell && Math.abs(lx) <= WELL_HALF_EXTENT + 0.3 && Math.abs(lz) <= WELL_HALF_EXTENT + 0.3) continue;
    looseBooks.push({
      id: `${key}_lb_${i}`,
      x: lx,
      z: lz,
      rotY: hash2D(cx, cz, 550 + i) * Math.PI * 2,
      color: LOOSE_BOOK_COLORS[i % LOOSE_BOOK_COLORS.length],
    });
  }

  // Weathered rubble
  const rubble: RubbleChunk[] = [];
  const rubbleCount = 3 + Math.floor(hash2D(cx, cz, 600) * 4);
  for (let i = 0; i < rubbleCount; i++) {
    const sx = i % 2 === 0 ? -1 : 1;
    const sz = i % 4 < 2 ? -1 : 1;
    rubble.push({
      x: sx * (5.8 + hash2D(cx, cz, 610 + i) * 1.1),
      z: sz * (5.8 + hash2D(cx, cz, 620 + i) * 1.1),
      scale: 0.08 + hash2D(cx, cz, 630 + i) * 0.14,
      rotY: hash2D(cx, cz, 640 + i) * Math.PI * 2,
    });
  }

  // Hanging iron chains draped across pillars & ceilings throughout the library
  const chains: HangingChain[] = [];
  if ((cx === 0 && cz === 0) || hash2D(cx, cz, 801) > 0.25) {
    chains.push({
      start: [-6.8, 6.4, -6.8],
      end: [6.8, 6.4, -6.8],
      sag: 1.35,
      links: 24,
    });
  }
  if ((cx === 0 && cz === 0) || hash2D(cx, cz, 802) > 0.35) {
    chains.push({
      start: [-6.8, 6.2, 6.8],
      end: [-6.8, 6.2, -6.8],
      sag: 1.25,
      links: 22,
    });
  }
  if (hash2D(cx, cz, 803) > 0.45) {
    // Vertical hanging ceiling chain dangling in shadowed corner
    const sx = hash2D(cx, cz, 804) > 0.5 ? 5.2 : -5.2;
    const sz = hash2D(cx, cz, 805) > 0.5 ? 5.2 : -5.2;
    chains.push({
      start: [sx, WALL_HEIGHT - 0.1, sz],
      end: [sx, 3.6 + hash2D(cx, cz, 806) * 1.8, sz],
      sag: 0,
      links: 14,
    });
  }

  // Scattered skulls resting on pillar ledges, book stacks, and shadowed corners
  const skulls: SkullPlacement[] = [];
  if (cx === 0 && cz === 0) {
    skulls.push({
      x: -5.5,
      y: 0.28,
      z: -5.6,
      rotY: 0.72,
      scale: 1.0,
      withCandle: true,
      lightId: `${key}_skull_0`,
    });
    roomLightIds.push(`${key}_skull_0`);
  } else if (hash2D(cx, cz, 850) > 0.42) {
    const sx = hash2D(cx, cz, 851) > 0.5 ? 5.6 : -5.6;
    const sz = hash2D(cx, cz, 852) > 0.5 ? -5.5 : 5.5;
    const withCandle = hash2D(cx, cz, 853) > 0.5;
    const lightId = withCandle ? `${key}_skull_0` : undefined;
    if (lightId) roomLightIds.push(lightId);
    skulls.push({
      x: sx,
      y: 0.14,
      z: sz,
      rotY: hash2D(cx, cz, 854) * Math.PI * 2,
      scale: 0.92 + hash2D(cx, cz, 855) * 0.22,
      withCandle,
      lightId,
    });
  }

  // Deterministic wooden floor inlays / aisles (rendered at y = 0.006 under rugs)
  const woodZones: WoodFloorZone[] = [];
  if (archetype === 'grand_nave') {
    woodZones.push(
      { x: -3.9, z: 0, width: 1.9, depth: 8.6 },
      { x: 3.9, z: 0, width: 1.9, depth: 8.6 }
    );
  } else if (archetype === 'rotunda_parlor') {
    woodZones.push({ x: 0, z: 0, width: 8.6, depth: 8.6 });
  } else if (archetype === 'labyrinth_stacks') {
    woodZones.push(
      { x: -4.4, z: 0, width: 2.6, depth: 10.6 },
      { x: 4.4, z: 0, width: 2.6, depth: 10.6 }
    );
  } else if (archetype === 'twilight_study') {
    woodZones.push({ x: 0, z: 0, width: 10.8, depth: 10.8 });
  }

  // Deterministic shattered crystal/glass debris patches
  const glassPatches: GlassPatch[] = [];
  const addGlassPatch = (px: number, pz: number, radius: number, seedBase: number) => {
    const shardCount = 10 + Math.floor(hash2D(cx, cz, seedBase) * 5);
    const shards: GlassShard[] = [];
    for (let i = 0; i < shardCount; i++) {
      const ang = hash2D(cx, cz, seedBase + 10 + i) * Math.PI * 2;
      const dist = Math.sqrt(hash2D(cx, cz, seedBase + 40 + i)) * radius * 0.86;
      shards.push({
        dx: Math.cos(ang) * dist,
        dz: Math.sin(ang) * dist,
        rotY: hash2D(cx, cz, seedBase + 70 + i) * Math.PI * 2,
        scaleX: 0.08 + hash2D(cx, cz, seedBase + 100 + i) * 0.14,
        scaleZ: 0.05 + hash2D(cx, cz, seedBase + 130 + i) * 0.09,
      });
    }
    glassPatches.push({ x: px, z: pz, radius, shards });
  };

  if (cx === 0 && cz === 0) {
    addGlassPatch(2.4, 5.4, 1.15, 700);
    addGlassPatch(-2.5, -5.2, 1.05, 750);
  } else if (hasChandelier || hash2D(cx, cz, 710) > 0.38) {
    const sx = hash2D(cx, cz, 711) > 0.5 ? 1 : -1;
    const sz = hash2D(cx, cz, 712) > 0.5 ? 1 : -1;
    const px = sx * (2.5 + hash2D(cx, cz, 713) * 1.4);
    const pz = sz * (3.8 + hash2D(cx, cz, 714) * 1.6);
    addGlassPatch(px, pz, 0.95 + hash2D(cx, cz, 715) * 0.3, 720);
  }

  const shiftedColliders =
    worldY === 0
      ? colliders
      : colliders.map((b) => ({
          ...b,
          minY: (b.minY ?? 0) + worldY,
          maxY: (b.maxY ?? WALL_HEIGHT) + worldY,
        }));

  const layout: ChunkLayout = {
    cx,
    floor,
    cz,
    worldX,
    worldY,
    worldZ,
    archetype,
    hasNorthArch,
    hasWestArch,
    hasLowNorthBeam,
    hasLowWestBeam,
    hasChandelier,
    hasBalcony,
    hasCobwebs,
    northPaintingIdx,
    westPaintingIdx,
    desks,
    chairs,
    shelves,
    candelabras,
    bookStacks,
    looseBooks,
    rubble,
    chains,
    skulls,
    woodZones,
    glassPatches,
    colliders: shiftedColliders,
    roomLightIds,
  };

  if (layoutCache.size >= LAYOUT_CACHE_MAX_ROOMS) {
    const oldestKey = layoutCache.keys().next().value;
    if (oldestKey !== undefined) {
      layoutCache.delete(oldestKey);
    }
  }
  layoutCache.set(key, layout);
  return layout;
}

export function isWorldBlocked(
  x: number,
  z: number,
  playerHeight = PLAYER_STAND_HEIGHT,
  playerBaseY = 0
): boolean {
  const playerTopY = playerBaseY + playerHeight;
  const floor = yToFloor(playerBaseY);
  const { cx, cz } = getChunkCoords(x, playerBaseY, z);
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      const layout = getChunkLayout(cx + dx, cz + dz, floor);
      for (const b of layout.colliders) {
        const bMinY = b.minY ?? 0;
        const bMaxY = b.maxY ?? WALL_HEIGHT;
        if (
          x > b.minX &&
          x < b.maxX &&
          z > b.minZ &&
          z < b.maxZ &&
          playerTopY > bMinY &&
          playerBaseY < bMaxY
        ) {
          return true;
        }
      }
    }
  }
  return false;
}

function segmentIntersectsColliderXZ(
  x0: number,
  z0: number,
  dx: number,
  dz: number,
  b: ColliderBox
): boolean {
  let tmin = 0;
  let tmax = 1;

  if (Math.abs(dx) < 1e-8) {
    if (x0 <= b.minX || x0 >= b.maxX) return false;
  } else {
    const invDx = 1 / dx;
    let t1 = (b.minX - x0) * invDx;
    let t2 = (b.maxX - x0) * invDx;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return false;
  }

  if (Math.abs(dz) < 1e-8) {
    if (z0 <= b.minZ || z0 >= b.maxZ) return false;
  } else {
    const invDz = 1 / dz;
    let t1 = (b.minZ - z0) * invDz;
    let t2 = (b.maxZ - z0) * invDz;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return false;
  }

  return tmin <= tmax;
}

/**
 * Returns true if the horizontal segment from `(x0, z0)` to `(x1, z1)` at height `testY`
 * is unobstructed by walls, pillars, shelves, or beams. Zero per-call allocations.
 */
export function hasLineOfSightXZ(
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  testY = 1.6
): boolean {
  const dxSeg = x1 - x0;
  const dzSeg = z1 - z0;
  const midX = (x0 + x1) * 0.5;
  const midZ = (z0 + z1) * 0.5;
  const floor = yToFloor(testY);
  const { cx, cz } = getChunkCoords(midX, testY, midZ);

  for (let ox = -1; ox <= 1; ox++) {
    for (let oz = -1; oz <= 1; oz++) {
      const layout = getChunkLayout(cx + ox, cz + oz, floor);
      for (let i = 0; i < layout.colliders.length; i++) {
        const b = layout.colliders[i];
        const bMinY = b.minY ?? 0;
        const bMaxY = b.maxY ?? WALL_HEIGHT;
        if (testY < bMinY || testY > bMaxY) continue;
        if (segmentIntersectsColliderXZ(x0, z0, dxSeg, dzSeg, b)) {
          return false;
        }
      }
    }
  }
  return true;
}

/**
 * Returns the lowest collider underside above `minClearBaseY` at `(x, z)`,
 * or the floor ceiling when there is no overhead obstruction.
 */
export function getCeilingClearanceAt(x: number, z: number, minClearBaseY = 0.5): number {
  const floor = yToFloor(minClearBaseY);
  const { cx, cz } = getChunkCoords(x, minClearBaseY, z);
  const localX = x - cx * CHUNK_SIZE;
  const localZ = z - cz * CHUNK_SIZE;
  const { ceilingHoles } = getRoomVerticalFeatures(cx, floor, cz);
  const inCeilingHole = ceilingHoles.some(
    (h) =>
      localX >= h.minLx &&
      localX <= h.maxLx &&
      localZ >= h.minLz &&
      localZ <= h.maxLz
  );
  let lowestCeiling = floorToBaseY(floor + (inCeilingHole ? 2 : 1));
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      const layout = getChunkLayout(cx + dx, cz + dz, floor);
      for (const b of layout.colliders) {
        const bMinY = b.minY ?? 0;
        const bMaxY = b.maxY ?? WALL_HEIGHT;
        if (
          bMinY > minClearBaseY &&
          bMaxY > bMinY &&
          x > b.minX &&
          x < b.maxX &&
          z > b.minZ &&
          z < b.maxZ &&
          bMinY < lowestCeiling
        ) {
          lowestCeiling = bMinY;
        }
      }
    }
  }
  return lowestCeiling;
}

export function canStandAt(x: number, z: number, playerBaseY = 0): boolean {
  return getCeilingClearanceAt(x, z, playerBaseY + 0.5) - playerBaseY >= PLAYER_STAND_HEIGHT;
}

/**
 * Returns the floor surface material under world coordinates `(x, z)` matching
 * the rendered stone floor, wooden inlays, carpets/rugs, and shattered glass zones.
 */
export function getSurfaceAt(x: number, z: number, floor = 0): SurfaceKind {
  const { cx, cz } = getChunkCoords(x, floorToBaseY(floor), z);
  const layout = getChunkLayout(cx, cz, floor);
  const lx = x - layout.worldX;
  const lz = z - layout.worldZ;

  for (let i = 0; i < layout.glassPatches.length; i++) {
    const patch = layout.glassPatches[i];
    const dx = lx - patch.x;
    const dz = lz - patch.z;
    if (dx * dx + dz * dz <= patch.radius * patch.radius) {
      return 'glass';
    }
  }

  if (
    (layout.archetype === 'whisper_gallery' || layout.archetype === 'grand_nave') &&
    Math.abs(lx) <= 1.7 &&
    Math.abs(lz) <= (CHUNK_SIZE - 0.1) * 0.5
  ) {
    return 'rug';
  }

  for (let i = 0; i < layout.desks.length; i++) {
    const desk = layout.desks[i];
    const dx = lx - desk.localX;
    const dz = lz - desk.localZ;
    const cos = Math.cos(desk.rotY);
    const sin = Math.sin(desk.rotY);
    const rx = dx * cos - dz * sin;
    const rz = dx * sin + dz * cos;
    if (Math.abs(rx) <= 2.6 && Math.abs(rz) <= 2.0) {
      return 'rug';
    }
  }

  for (let i = 0; i < layout.woodZones.length; i++) {
    const wood = layout.woodZones[i];
    if (
      Math.abs(lx - wood.x) <= wood.width * 0.5 &&
      Math.abs(lz - wood.z) <= wood.depth * 0.5
    ) {
      return 'wood';
    }
  }

  return 'stone';
}

export function findSafeSpawnNear(
  targetX: number,
  targetZ: number,
  playerBaseY = 0
): [number, number] {
  if (!isWorldBlocked(targetX, targetZ, PLAYER_STAND_HEIGHT, playerBaseY)) {
    return [targetX, targetZ];
  }
  for (let r = 1.4; r <= 7; r += 0.7) {
    for (let a = 0; a < 12; a++) {
      const angle = (a / 12) * Math.PI * 2;
      const sx = targetX + Math.cos(angle) * r;
      const sz = targetZ + Math.sin(angle) * r;
      if (!isWorldBlocked(sx, sz, PLAYER_STAND_HEIGHT, playerBaseY)) return [sx, sz];
    }
  }
  return [0, 4.4];
}

export function pickRandomDriftingPlacement(excludeCx: number, excludeCz: number): {
  position: [number, number, number];
  rotation: [number, number, number];
  placementType: 'surface' | 'floating';
} {
  let rx = excludeCx;
  let rz = excludeCz;
  while (rx === excludeCx && rz === excludeCz) {
    rx = Math.floor(Math.random() * 61) - 30;
    rz = Math.floor(Math.random() * 61) - 30;
  }

  const layout = getChunkLayout(rx, rz);

  if (layout.desks.length > 0 && Math.random() > 0.45) {
    const d = layout.desks[0];
    return {
      position: [layout.worldX + d.localX, 0.94, layout.worldZ + d.localZ],
      rotation: [-Math.PI / 2, (Math.random() - 0.5) * 0.6, 0],
      placementType: 'surface',
    };
  }

  const [sx, sz] = findSafeSpawnNear(
    layout.worldX + (Math.random() - 0.5) * 8,
    layout.worldZ + (Math.random() - 0.5) * 8
  );
  return {
    position: [sx, 1.35 + Math.random() * 0.9, sz],
    rotation: [0, Math.random() * Math.PI * 2, 0],
    placementType: 'floating',
  };
}

const BOOK_TITLES = [
  'On Lanterns That Outlive Their Keepers',
  'Margins of the Third Hall',
  'Letters Never Posted in Winter',
  'Index of Quiet Rooms',
  'The Velvet Hour',
  'A Brief Atlas of Forgotten Stairs',
  'Notes Left Between Chapters',
  'Of Dust, Wax, and Still Air',
  'Seven Corridors Before Dawn',
  'The Unfinished Ledger',
];

const BOOK_EXCERPTS = [
  'Whoever walks far enough past the fourth arch begins to hear the silence breathe. Leave a small word behind; someone will need it long after your lantern burns low.',
  'The pages here were never numbered. Every shelf remembers the weight of hands that paused, read a single sentence, and walked on without a sound.',
  'Do not hurry through the dark corridors. The light you carry is small on purpose—some things are kinder when met one step at a time.',
  'On the margin, someone wrote in faded ochre ink: "If you find this room again, know that I sat in the corner chair until the wax cooled."',
  'Between the tall bindings of black linen lies a folded slip of ivory paper. The handwriting is steady, unhurried, and meant for whoever opened it today.',
  'Certain chandeliers burn for decades without smoke, until a wanderer reaches up and grants them rest.',
  'We collect rooms we have never seen before, yet recognize the moment our shadow crosses the threshold.',
  'A library without walls does not keep secrets to hide them—it keeps them safe until the right stranger pulls the spine.',
];

export function getBookPassage(bookKey: string): { title: string; author: string; excerpt: string } {
  let h = 2166136261;
  for (let i = 0; i < bookKey.length; i++) {
    h ^= bookKey.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const idx = h >>> 0;
  const title = BOOK_TITLES[idx % BOOK_TITLES.length];
  const excerpt = BOOK_EXCERPTS[(idx >>> 4) % BOOK_EXCERPTS.length];
  const volume = ((idx >>> 8) % 89) + 1;
  return {
    title,
    author: `Veylune Archive · Vol. ${volume}`,
    excerpt,
  };
}
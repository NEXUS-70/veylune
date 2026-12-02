import { WALL_HEIGHT, CHUNK_SIZE, floorToBaseY, hash2D, yToFloor } from './world';

export type StairKind = 'spiral' | 'ramp' | 'ladder';
export type BaySlot = 'NE' | 'NW' | 'SE' | 'SW';

export interface RoomHole {
  minLx: number;
  maxLx: number;
  minLz: number;
  maxLz: number;
}

export interface VerticalTransition extends RoomHole {
  id: string;
  cx: number;
  lowFloor: number;
  highFloor: number;
  cz: number;
  bay: BaySlot;
  kind: StairKind;
  baseY: number;
  topY: number;
  centerLx: number;
  centerLz: number;
  worldMinX: number;
  worldMaxX: number;
  worldMinZ: number;
  worldMaxZ: number;
}

export const WELL_HALF_EXTENT = 3.6;
export const WELL_STREAM_CONTEXT_FLOORS = 2;

export const WELL_HOLE: RoomHole = {
  minLx: -WELL_HALF_EXTENT,
  maxLx: WELL_HALF_EXTENT,
  minLz: -WELL_HALF_EXTENT,
  maxLz: WELL_HALF_EXTENT,
};

/**
 * Returns true if the vertical column `(cx, cz)` is a tall open Well atrium passing through floors.
 * Origin `(0, 0)` and the main staircase spine `(1, 0)` are excluded; `(2, 0)` is a guaranteed Well.
 */
export function isWellColumn(cx: number, cz: number): boolean {
  if ((cx === 0 && cz === 0) || (cx === 1 && cz === 0)) return false;
  if (cx === 2 && cz === 0) return true;
  return hash2D(cx, cz, 940, 0) > 0.89;
}

const BAY_RECTS: Record<BaySlot, RoomHole> = {
  NE: { minLx: 2.2, maxLx: 5.4, minLz: -5.4, maxLz: -2.2 },
  NW: { minLx: -5.4, maxLx: -2.2, minLz: -5.4, maxLz: -2.2 },
  SE: { minLx: 2.2, maxLx: 5.4, minLz: 2.2, maxLz: 5.4 },
  SW: { minLx: -5.4, maxLx: -2.2, minLz: 2.2, maxLz: 5.4 },
};

/**
 * Deterministic bay assignment between `lowFloor` and `lowFloor + 1` so stacked shafts
 * never overlap on consecutive floors:
 * - lowFloor >= 0: even -> NE, odd -> NW
 * - lowFloor < 0: odd (|-1|, |-3|) -> SE, even (|-2|, |-4|) -> SW
 */
export function getBayForTransition(lowFloor: number): BaySlot {
  if (lowFloor >= 0) {
    return lowFloor % 2 === 0 ? 'NE' : 'NW';
  }
  return Math.abs(lowFloor) % 2 === 1 ? 'SE' : 'SW';
}

function makeTransition(
  cx: number,
  lowFloor: number,
  cz: number,
  bay: BaySlot,
  kind: StairKind
): VerticalTransition {
  const rect = BAY_RECTS[bay];
  const worldX = cx * CHUNK_SIZE;
  const worldZ = cz * CHUNK_SIZE;
  const baseY = floorToBaseY(lowFloor);
  return {
    id: `${cx}_${lowFloor}_${cz}_${bay}`,
    cx,
    lowFloor,
    highFloor: lowFloor + 1,
    cz,
    bay,
    kind,
    ...rect,
    baseY,
    topY: baseY + WALL_HEIGHT,
    centerLx: (rect.minLx + rect.maxLx) * 0.5,
    centerLz: (rect.minLz + rect.maxLz) * 0.5,
    worldMinX: worldX + rect.minLx,
    worldMaxX: worldX + rect.maxLx,
    worldMinZ: worldZ + rect.minLz,
    worldMaxZ: worldZ + rect.maxLz,
  };
}

/**
 * Returns the vertical transition (if any) starting at `(cx, lowFloor, cz)` and climbing
 * up to `(cx, lowFloor + 1, cz)`. Never spawns inside `(0, 0, 0)` origin hall.
 */
export function getUpTransitionAt(
  cx: number,
  lowFloor: number,
  cz: number
): VerticalTransition | null {
  if (cx === 0 && cz === 0) return null;
  if (isWellColumn(cx, cz)) return null;

  // Main spine at (1, F, 0): guarantees unbroken bidirectional path 0 -> +1 -> +2 and 0 -> -1 -> -2
  if (cx === 1 && cz === 0) {
    const bay = getBayForTransition(lowFloor);
    const kind: StairKind =
      lowFloor === 0 ? 'ramp' : lowFloor === -1 ? 'spiral' : Math.abs(lowFloor) % 2 === 1 ? 'ladder' : 'spiral';
    return makeTransition(cx, lowFloor, cz, bay, kind);
  }

  const h = hash2D(cx, cz, 915, lowFloor);
  if (h < 0.82) return null;

  const bay = getBayForTransition(lowFloor);
  const kRoll = hash2D(cx, cz, 916, lowFloor);
  const kind: StairKind = kRoll < 0.34 ? 'spiral' : kRoll < 0.68 ? 'ramp' : 'ladder';
  return makeTransition(cx, lowFloor, cz, bay, kind);
}

/**
 * Returns ceiling & floor openings + transition models belonging to room `(cx, floor, cz)`.
 */
export function getRoomVerticalFeatures(cx: number, floor: number, cz: number): {
  isWell: boolean;
  upTransition: VerticalTransition | null;
  downArrival: VerticalTransition | null;
  ceilingHoles: RoomHole[];
  floorHoles: RoomHole[];
} {
  const isWell = isWellColumn(cx, cz);
  const upTransition = getUpTransitionAt(cx, floor, cz);
  const downArrival = getUpTransitionAt(cx, floor - 1, cz);
  const ceilingHoles: RoomHole[] = [];
  const floorHoles: RoomHole[] = [];
  if (isWell) {
    ceilingHoles.push(WELL_HOLE);
    floorHoles.push(WELL_HOLE);
  }
  if (upTransition) ceilingHoles.push(upTransition);
  if (downArrival) floorHoles.push(downArrival);
  return { isWell, upTransition, downArrival, ceilingHoles, floorHoles };
}

export interface StreamedRoomTarget {
  key: string;
  cx: number;
  floor: number;
  cz: number;
  dist: number;
}

/**
 * Streaming rule: load the current floor fully (3x3), plus only ~2 floors of vertical context
 * through Well shafts (`±2` floors) and immediate stair/ramp/ladder connections (`±1` floor).
 */
export function getStreamedRoomKeys(
  playerCx: number,
  playerFloor: number,
  playerCz: number,
  radius = 1
): StreamedRoomTarget[] {
  const map = new Map<string, StreamedRoomTarget>();

  const pushTarget = (cx: number, floor: number, cz: number, dist: number) => {
    const key = `${cx}_${floor}_${cz}`;
    const existing = map.get(key);
    if (!existing || dist < existing.dist) {
      map.set(key, { key, cx, floor, cz, dist });
    }
  };

  for (let dx = -radius; dx <= radius; dx++) {
    for (let dz = -radius; dz <= radius; dz++) {
      const cx = playerCx + dx;
      const cz = playerCz + dz;
      const horiz = Math.abs(dx) + Math.abs(dz);
      pushTarget(cx, playerFloor, cz, horiz);

      if (isWellColumn(cx, cz)) {
        if (horiz <= 1) {
          for (let df = -WELL_STREAM_CONTEXT_FLOORS; df <= WELL_STREAM_CONTEXT_FLOORS; df++) {
            if (df === 0) continue;
            pushTarget(cx, playerFloor + df, cz, Math.abs(df) + horiz * 0.5);
          }
        }
      } else if (horiz === 0) {
        const curFeat = getRoomVerticalFeatures(cx, playerFloor, cz);
        if (curFeat.upTransition) {
          pushTarget(cx, playerFloor + 1, cz, 1.2);
        }
        if (curFeat.downArrival) {
          pushTarget(cx, playerFloor - 1, cz, 1.2);
        }
      }
    }
  }

  return Array.from(map.values()).sort((a, b) => a.dist - b.dist);
}

/**
 * Splits a floor or ceiling plane `[-half..+half]` into axis-aligned rectangles excluding holes.
 * Returns 1 single rectangle when `holes` is empty (Floor 0 origin hall untouched).
 */
export function buildRectsExcludingHoles(
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  holes: readonly RoomHole[]
): Array<{ x: number; z: number; w: number; d: number }> {
  let rects: Array<{ minX: number; maxX: number; minZ: number; maxZ: number }> = [
    { minX, maxX, minZ, maxZ },
  ];

  for (const h of holes) {
    const next: typeof rects = [];
    for (const r of rects) {
      const ix0 = Math.max(r.minX, h.minLx);
      const ix1 = Math.min(r.maxX, h.maxLx);
      const iz0 = Math.max(r.minZ, h.minLz);
      const iz1 = Math.min(r.maxZ, h.maxLz);
      if (ix0 >= ix1 || iz0 >= iz1) {
        next.push(r);
        continue;
      }
      if (r.minX < ix0) next.push({ minX: r.minX, maxX: ix0, minZ: r.minZ, maxZ: r.maxZ });
      if (ix1 < r.maxX) next.push({ minX: ix1, maxX: r.maxX, minZ: r.minZ, maxZ: r.maxZ });
      if (r.minZ < iz0) next.push({ minX: ix0, maxX: ix1, minZ: r.minZ, maxZ: iz0 });
      if (iz1 < r.maxZ) next.push({ minX: ix0, maxX: ix1, minZ: iz1, maxZ: r.maxZ });
    }
    rects = next;
  }

  return rects
    .filter((r) => r.maxX - r.minX > 0.02 && r.maxZ - r.minZ > 0.02)
    .map((r) => ({
      x: (r.minX + r.maxX) * 0.5,
      z: (r.minZ + r.maxZ) * 0.5,
      w: r.maxX - r.minX,
      d: r.maxZ - r.minZ,
    }));
}

/** Checks if a local `(lx, lz)` furniture point with padding `pad` touches any vertical shaft in the room. */
export function overlapsVerticalBay(
  cx: number,
  floor: number,
  cz: number,
  lx: number,
  lz: number,
  pad = 0.8
): boolean {
  const { ceilingHoles, floorHoles } = getRoomVerticalFeatures(cx, floor, cz);
  for (const h of [...ceilingHoles, ...floorHoles]) {
    if (
      lx >= h.minLx - pad &&
      lx <= h.maxLx + pad &&
      lz >= h.minLz - pad &&
      lz <= h.maxLz + pad
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Evaluates ramp / spiral height at local offset `(relX, relZ)` in `[0..1] x [0..1]` inside bay,
 * returning an interpolated height in `[0..WALL_HEIGHT]`.
 */
function sampleTransitionLocalHeight(t: VerticalTransition, wx: number, wz: number, curFootY: number): number {
  const u = Math.max(0, Math.min(1, (wx - t.worldMinX) / (t.worldMaxX - t.worldMinX)));
  const v = Math.max(0, Math.min(1, (wz - t.worldMinZ) / (t.worldMaxZ - t.worldMinZ)));

  if (t.kind === 'ramp') {
    // Switchback U-ramp inside bay:
    // Lower leg (v < 0.5): walks west->east (u: 0..1) rising 0 -> WALL_HEIGHT * 0.5
    // Upper leg (v >= 0.5): walks east->west (1-u: 0..1) rising WALL_HEIGHT * 0.5 -> WALL_HEIGHT
    const raw =
      v < 0.5
        ? u * 0.5 * WALL_HEIGHT
        : (0.5 + (1 - u) * 0.5) * WALL_HEIGHT;
    return t.baseY + raw;
  }

  // Spiral staircase around bay center: continuous angular progress tuned to player's current height
  const dx = wx - (t.cx * CHUNK_SIZE + t.centerLx);
  const dz = wz - (t.cz * CHUNK_SIZE + t.centerLz);
  const angle = Math.atan2(dz, dx); // -PI..PI
  const normAngle = (angle + Math.PI) / (Math.PI * 2); // 0..1 per turn
  const turns = 1.5;
  const relHeight = Math.max(0, Math.min(WALL_HEIGHT, curFootY - t.baseY));
  const estTurn = Math.floor((relHeight / WALL_HEIGHT) * turns);
  let bestY = t.baseY;
  let bestDiff = Infinity;
  for (let turn = Math.max(0, estTurn - 1); turn <= Math.min(2, estTurn + 1); turn++) {
    const prog = (turn + normAngle) / turns;
    if (prog < -0.08 || prog > 1.08) continue;
    const candY = t.baseY + Math.max(0, Math.min(1, prog)) * WALL_HEIGHT;
    const diff = Math.abs(candY - curFootY);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestY = candY;
    }
  }
  return bestY;
}

export interface VerticalSurfaceSample {
  mode: 'flat' | 'ramp' | 'ladder';
  surfaceY: number;
  floorSupportY: number;
  transition: VerticalTransition | null;
}

/**
 * Resolves walkable elevation (`floorSupportY` / `ramp` / `ladder`) for world `(x, footY, z)`.
 * Keeps players moving smoothly up and down ramps, spirals, and ladders between floors.
 */
export function sampleWalkableGround(x: number, footY: number, z: number): VerticalSurfaceSample {
  const cx = Math.floor((x + CHUNK_SIZE / 2) / CHUNK_SIZE);
  const cz = Math.floor((z + CHUNK_SIZE / 2) / CHUNK_SIZE);
  const approxFloor = yToFloor(footY + 0.35);

  // Check transitions anchored at approxFloor (climbing up) or approxFloor - 1 (arriving / descending)
  for (const lf of [approxFloor, approxFloor - 1]) {
    const t = getUpTransitionAt(cx, lf, cz);
    if (!t) continue;
    if (x >= t.worldMinX && x <= t.worldMaxX && z >= t.worldMinZ && z <= t.worldMaxZ) {
      if (t.kind === 'ladder') {
        return {
          mode: 'ladder',
          surfaceY: footY,
          floorSupportY: t.baseY,
          transition: t,
        };
      }
      const slopeY = sampleTransitionLocalHeight(t, x, z, footY);
      if (footY <= slopeY + 1.45 && footY >= slopeY - 1.65) {
        return {
          mode: 'ramp',
          surfaceY: slopeY,
          floorSupportY: slopeY,
          transition: t,
        };
      }
      return {
        mode: 'flat',
        surfaceY: floorToBaseY(approxFloor),
        floorSupportY: t.baseY,
        transition: t,
      };
    }
  }

  const baseY = floorToBaseY(approxFloor);
  return {
    mode: 'flat',
    surfaceY: baseY,
    floorSupportY: baseY,
    transition: null,
  };
}

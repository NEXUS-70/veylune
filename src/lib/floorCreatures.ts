import { getFloorProfile } from './floorProfile';
import { FORBIDDEN_BOOK_KEY } from './lore';
import { WALL_HEIGHT } from './world';

export const HORNED_ONE_MAX_INSTANCES = 3;
export const HORNED_ONE_FIRE_MAX_DIST_M = 12.5;
export const HORNED_ONE_CLOSE_GLOW_M = 4.2;
export const HORNED_ONE_BACKLIGHT_DOT_MIN = 0.52;

export const INK_THING_DURATION_SEC = 8.5;
export const INK_THING_TENDRIL_COUNT = 12;
export const INK_THING_WET_SHELF_RATIO = 0.24;

export interface WetInkBookCheckInput {
  bookKey: string;
  isEdited?: boolean;
  floor?: number;
}

export interface ActiveInkThing {
  id: string;
  bookKey: string;
  floor: number;
  x: number;
  y: number;
  z: number;
  ageSec: number;
  durationSec: number;
  seed: number;
  source: 'opened' | 'written';
}

export interface HornedOneOffset {
  dx: number;
  dz: number;
  scale: number;
  yawOffset: number;
  phase: number;
}

export interface HornedBacklightResult {
  visible: boolean;
  silhouetteFactor: number;
}

function hashStringUnit(key: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Horned Ones dwell strictly on Burn floors and only while fire is burning nearby. */
export function canSpawnHornedOne(floorNumber: number, fireActive: boolean): boolean {
  if (!fireActive) return false;
  return getFloorProfile(floorNumber).rule === 'Burn';
}

/** Deterministic silhouette offsets behind the Burn-floor central fire anchor. */
export function getHornedOneAnchorOffsets(floorNumber: number): HornedOneOffset[] {
  const jitter = (hashStringUnit(`horned:${floorNumber}`) - 0.5) * 0.6;
  return [
    { dx: -2.05 + jitter * 0.4, dz: -2.6, scale: 1.04, yawOffset: 0.24, phase: 0.2 },
    { dx: 1.95 - jitter * 0.4, dz: -2.85, scale: 1.12, yawOffset: -0.28, phase: 1.9 },
    { dx: 0.15 + jitter * 0.5, dz: -3.55, scale: 0.96, yawOffset: 0.05, phase: 3.7 },
  ];
}

/** Compute fire-backed silhouette visibility (0 in darkness away from flame alignment). */
export function computeHornedOneFireBacklight(
  entityX: number,
  entityY: number,
  entityZ: number,
  fireX: number,
  fireY: number,
  fireZ: number,
  cameraX: number,
  cameraY: number,
  cameraZ: number
): HornedBacklightResult {
  const fdx = entityX - fireX;
  const fdy = entityY - fireY;
  const fdz = entityZ - fireZ;
  const fireDist = Math.hypot(fdx, fdy * 0.5, fdz);
  if (fireDist > HORNED_ONE_FIRE_MAX_DIST_M) {
    return { visible: false, silhouetteFactor: 0 };
  }

  const cfX = fireX - cameraX;
  const cfY = fireY - cameraY;
  const cfZ = fireZ - cameraZ;
  const cfLen = Math.hypot(cfX, cfY, cfZ) || 0.001;

  const ceX = entityX - cameraX;
  const ceY = entityY - cameraY;
  const ceZ = entityZ - cameraZ;
  const ceLen = Math.hypot(ceX, ceY, ceZ) || 0.001;

  const viewDot = (cfX * ceX + cfY * ceY + cfZ * ceZ) / (cfLen * ceLen);
  const fireProximity = 1 - Math.min(1, fireDist / HORNED_ONE_FIRE_MAX_DIST_M);
  const alignedWithFlame = viewDot >= HORNED_ONE_BACKLIGHT_DOT_MIN;
  const insideFlamePool = fireDist <= HORNED_ONE_CLOSE_GLOW_M;

  if (!alignedWithFlame && !insideFlamePool) {
    return { visible: false, silhouetteFactor: 0 };
  }

  const alignFactor = alignedWithFlame
    ? (viewDot - HORNED_ONE_BACKLIGHT_DOT_MIN) / (1 - HORNED_ONE_BACKLIGHT_DOT_MIN)
    : 0;
  const poolFactor = insideFlamePool ? (1 - fireDist / HORNED_ONE_CLOSE_GLOW_M) * 0.72 : 0;
  const silhouetteFactor = Math.min(
    1,
    Math.max(alignFactor * (0.45 + fireProximity * 0.55), poolFactor)
  );

  return {
    visible: silhouetteFactor > 0.06,
    silhouetteFactor,
  };
}

/** Identify whether a book carries wet ink (player-inscribed, forbidden, or deep ink-floor curio). */
export function isWetInkBook(input: WetInkBookCheckInput): boolean {
  if (input.isEdited) return true;
  if (input.bookKey === FORBIDDEN_BOOK_KEY) return true;
  const floor = input.floor ?? 0;
  const profile = getFloorProfile(floor);
  if (!profile.scareProfile.allowInkThings) return false;
  return hashStringUnit(`wet-ink:${floor}:${input.bookKey}`) < INK_THING_WET_SHELF_RATIO;
}

/** Ink-things emerge only from verified wet-ink books. */
export function canSpawnInkThingFromBook(
  book: { bookKey: string; isEdited?: boolean },
  floorNumber: number
): boolean {
  return isWetInkBook({
    bookKey: book.bookKey,
    isEdited: book.isEdited,
    floor: floorNumber,
  });
}

/** Create an active Ink-thing rising instance anchored to a book interaction spot. */
export function createActiveInkThing(params: {
  bookKey: string;
  floor: number;
  x: number;
  z: number;
  source: 'opened' | 'written';
}): ActiveInkThing {
  const seed = hashStringUnit(`${params.bookKey}:${Date.now()}`);
  return {
    id: `ink:${params.bookKey}:${Math.floor(seed * 10000)}`,
    bookKey: params.bookKey,
    floor: params.floor,
    x: params.x,
    y: params.floor * WALL_HEIGHT + 1.05,
    z: params.z,
    ageSec: 0,
    durationSec: INK_THING_DURATION_SEC,
    seed,
    source: params.source,
  };
}

/** Advance Ink-thing animation clock; returns null once dissolved. */
export function stepActiveInkThing(ink: ActiveInkThing, dt: number): ActiveInkThing | null {
  const nextAge = ink.ageSec + Math.max(0, dt);
  if (nextAge >= ink.durationSec) return null;
  return {
    ...ink,
    ageSec: nextAge,
  };
}

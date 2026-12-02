import type { LetterThread } from './letterSchema';

export type WardId = 'ward_elara' | 'ward_archivist' | 'ward_pell_odo';

export type WardProtectionKind = 'dark_contact' | 'hanger' | 'any';

export type WardLossTrigger =
  | 'chair_broken'
  | 'room_snuffed'
  | 'wet_book'
  | 'ran_past_watcher';

export type ContactScareKind =
  | 'dark_contact'
  | 'still_reader'
  | 'hanger'
  | 'watcher'
  | 'fire'
  | 'tier4_contact'
  | 'generic';

export type ContactResolutionOutcome = 'softened' | 'half_strength' | 'full';

export interface WardDefinition {
  id: WardId;
  name: string;
  giver: string;
  thread: LetterThread;
  protects: WardProtectionKind;
  specialNote: string;
  baseCharges: number;
  defaultTier: 1 | 2 | 3;
  lostBy: WardLossTrigger | 'never';
  color: string;
}

export interface ActiveWard {
  id: WardId;
  name: string;
  giver: string;
  thread: LetterThread;
  tier: 1 | 2 | 3;
  charges: number;
  maxCharges: number;
  warmthSec: number;
  maxWarmthSec: number;
  dormant: boolean;
  cracked: boolean;
  refreshSconcesNeeded: number;
}

export interface ContactScareInput {
  scareId?: string;
  kind: ContactScareKind;
  floor: number;
  candleLit: boolean;
}

export interface ContactResolutionResult {
  outcome: ContactResolutionOutcome;
  scareStrength: 1 | 2 | 3;
  usedWardId: WardId | null;
  usedWardTier: number | null;
  crackedWard: boolean;
  comicEffect: boolean;
  nextDirectorState: 'Relief';
  nextWards: ActiveWard[];
}

export const MAX_ACTIVE_WARDS = 3;
export const WARD_WARMTH_MAX_SEC = 300;
export const WARD_REFRESH_SCONCES = 3;

export const WARD_CATALOG: Record<WardId, WardDefinition> = {
  ward_elara: {
    id: 'ward_elara',
    name: "Elara's Ward",
    giver: 'Elara',
    thread: 'love',
    protects: 'dark_contact',
    specialNote: 'Softens contact while candle is off; Still Readers keep distance in the dark.',
    baseCharges: 2,
    defaultTier: 1,
    lostBy: 'chair_broken',
    color: '#e3bd6b',
  },
  ward_archivist: {
    id: 'ward_archivist',
    name: "Archivist's Ward",
    giver: 'Archivist IV',
    thread: 'faith',
    protects: 'hanger',
    specialNote: 'Silences overhead Hangers and stills rattling chains.',
    baseCharges: 2,
    defaultTier: 1,
    lostBy: 'room_snuffed',
    color: '#9dbfe0',
  },
  ward_pell_odo: {
    id: 'ward_pell_odo',
    name: "Pell & Odo's Ward",
    giver: 'Pell and Odo',
    thread: 'friendship',
    protects: 'any',
    specialNote: 'Turns any sudden contact scare comic instead of lethal.',
    baseCharges: 1,
    defaultTier: 1,
    lostBy: 'never',
    color: '#d9a7b8',
  },
};

export function getWardDefinition(id: string): WardDefinition | undefined {
  return (WARD_CATALOG as Record<string, WardDefinition | undefined>)[id];
}

export function getScareStrengthForFloor(floor: number): 1 | 2 | 3 {
  const depth = Math.abs(Math.trunc(floor));
  if (depth <= 6) return 1;
  if (depth <= 13) return 2;
  return 3;
}

export function computeWardTierForDepth(
  baseTier: 1 | 2 | 3,
  floor = 0
): 1 | 2 | 3 {
  const depth = Math.abs(Math.trunc(floor));
  if (depth >= 5) return 3;
  if (depth >= 2) return Math.max(baseTier, 2) as 1 | 2 | 3;
  return baseTier;
}

export function computeWardWarmthForDepth(floor = 0): number {
  const depth = Math.abs(Math.trunc(floor));
  const mult = 1 + Math.min(1.0, depth * 0.08);
  return Math.round(WARD_WARMTH_MAX_SEC * mult);
}

export function grantWard(
  wards: readonly ActiveWard[],
  wardId: WardId,
  tierOverride?: 1 | 2 | 3,
  floor = 0
): { nextWards: ActiveWard[]; granted: ActiveWard | null; pulsed: boolean } {
  const def = WARD_CATALOG[wardId];
  if (!def) return { nextWards: [...wards], granted: null, pulsed: false };

  const tier = computeWardTierForDepth(tierOverride ?? def.defaultTier, floor);
  const maxWarmthSec = computeWardWarmthForDepth(floor);
  const maxCharges = def.baseCharges + (tier >= 3 ? 2 : tier === 2 ? 1 : 0);
  const existingIdx = wards.findIndex((w) => w.id === wardId);
  if (existingIdx >= 0) {
    // No farming new copies: refresh warmth & restore up to tier-scaled charges
    const copy = wards.map((w, i) =>
      i === existingIdx
        ? {
            ...w,
            tier: Math.max(w.tier, tier) as 1 | 2 | 3,
            charges: Math.max(w.charges, maxCharges),
            maxCharges: Math.max(w.maxCharges, maxCharges),
            warmthSec: maxWarmthSec,
            maxWarmthSec: Math.max(w.maxWarmthSec, maxWarmthSec),
            dormant: false,
            refreshSconcesNeeded: 0,
          }
        : w
    );
    return { nextWards: copy, granted: copy[existingIdx], pulsed: false };
  }

  const created: ActiveWard = {
    id: def.id,
    name: def.name,
    giver: def.giver,
    thread: def.thread,
    tier,
    charges: maxCharges,
    maxCharges,
    warmthSec: maxWarmthSec,
    maxWarmthSec,
    dormant: false,
    cracked: false,
    refreshSconcesNeeded: 0,
  };

  if (wards.length >= MAX_ACTIVE_WARDS) {
    // Cap at 3 active wards; replace the oldest/weakest dormant ward if possible, else keep cap.
    const replaceIdx = wards.findIndex((w) => w.dormant);
    if (replaceIdx < 0) {
      return { nextWards: [...wards], granted: null, pulsed: false };
    }
    const next = [...wards];
    next[replaceIdx] = created;
    return { nextWards: next, granted: created, pulsed: wards.length === 0 };
  }

  return {
    nextWards: [...wards, created],
    granted: created,
    pulsed: wards.length === 0,
  };
}

export function tickWardWarmth(
  wards: readonly ActiveWard[],
  dt: number
): { nextWards: ActiveWard[]; changed: boolean } {
  if (wards.length === 0 || dt <= 0) {
    return { nextWards: wards as ActiveWard[], changed: false };
  }

  let changed = false;
  const next = wards.map((w) => {
    if (w.dormant || w.warmthSec <= 0) return w;
    const nextWarmth = Math.max(0, w.warmthSec - dt);
    const becameDormant = nextWarmth <= 0;
    if (becameDormant || Math.floor(nextWarmth) !== Math.floor(w.warmthSec)) {
      changed = true;
    }
    return {
      ...w,
      warmthSec: nextWarmth,
      dormant: becameDormant,
      refreshSconcesNeeded: becameDormant ? WARD_REFRESH_SCONCES : w.refreshSconcesNeeded,
    };
  });

  return { nextWards: changed ? next : (wards as ActiveWard[]), changed };
}

/**
 * Adds warmth (from gift candles or relighting sconces). Relighting 3 sconces wakes dormant wards.
 */
export function warmWardsOnRelight(wards: readonly ActiveWard[]): {
  nextWards: ActiveWard[];
  wokeWard: ActiveWard | null;
} {
  if (wards.length === 0) return { nextWards: wards as ActiveWard[], wokeWard: null };
  let wokeWard: ActiveWard | null = null;
  const nextWards = wards.map((w) => {
    if (!w.dormant) {
      return {
        ...w,
        warmthSec: Math.min(w.maxWarmthSec, w.warmthSec + 45),
      };
    }
    const rem = Math.max(0, w.refreshSconcesNeeded - 1);
    if (rem === 0) {
      const woken: ActiveWard = {
        ...w,
        dormant: false,
        warmthSec: w.maxWarmthSec,
        refreshSconcesNeeded: 0,
      };
      wokeWard = woken;
      return woken;
    }
    return { ...w, refreshSconcesNeeded: rem };
  });
  return { nextWards, wokeWard };
}

export function addGiftCandleWarmth(
  wards: readonly ActiveWard[],
  seconds = 90
): ActiveWard[] {
  if (wards.length === 0) return wards as ActiveWard[];
  return wards.map((w, idx) =>
    idx === 0
      ? {
          ...w,
          dormant: false,
          warmthSec: Math.min(w.maxWarmthSec, w.warmthSec + seconds),
          refreshSconcesNeeded: 0,
        }
      : w
  );
}

export function applyWardLossRule(
  wards: readonly ActiveWard[],
  trigger: WardLossTrigger
): { nextWards: ActiveWard[]; lostWards: ActiveWard[] } {
  const lostWards: ActiveWard[] = [];
  const nextWards = wards.filter((w) => {
    const def = WARD_CATALOG[w.id];
    if (def && def.lostBy === trigger) {
      lostWards.push(w);
      return false;
    }
    return true;
  });
  return { nextWards, lostWards };
}

function wardMatchesScare(ward: ActiveWard, scare: ContactScareInput): boolean {
  if (ward.dormant || ward.warmthSec <= 0 || ward.charges <= 0) return false;
  const def = WARD_CATALOG[ward.id];
  if (!def) return false;

  switch (def.protects) {
    case 'any':
      return true;
    case 'dark_contact':
      return !scare.candleLit || scare.kind === 'dark_contact' || scare.kind === 'still_reader';
    case 'hanger':
      return scare.kind === 'hanger';
  }
}

/**
 * Resolves a Tier 4 contact scare against active wards per the veylune-tasks-wards table:
 * - ward.tier >= scareStrength -> softened (1 charge)
 * - ward.tier < scareStrength -> half_strength (1 charge, ward cracks)
 * - no matching active ward -> full contact
 * Caller transitions Dread Director to Relief afterwards.
 */
export function resolveContact(
  wards: readonly ActiveWard[],
  scare: ContactScareInput
): ContactResolutionResult {
  const scareStrength = getScareStrengthForFloor(scare.floor);

  let chosenIdx = -1;
  for (let i = 0; i < wards.length; i++) {
    const w = wards[i];
    if (!wardMatchesScare(w, scare)) continue;
    if (chosenIdx < 0) {
      chosenIdx = i;
      continue;
    }
    const prev = wards[chosenIdx];
    const wSpecific = WARD_CATALOG[w.id].protects !== 'any';
    const prevSpecific = WARD_CATALOG[prev.id].protects !== 'any';
    if (
      w.tier > prev.tier ||
      (w.tier === prev.tier && wSpecific && !prevSpecific)
    ) {
      chosenIdx = i;
    }
  }

  if (chosenIdx < 0) {
    return {
      outcome: 'full',
      scareStrength,
      usedWardId: null,
      usedWardTier: null,
      crackedWard: false,
      comicEffect: false,
      nextDirectorState: 'Relief',
      nextWards: [...wards],
    };
  }

  const chosen = wards[chosenIdx];
  const softened = chosen.tier >= scareStrength;
  const crackedWard = !softened;
  const remainingCharges = Math.max(0, chosen.charges - 1);

  const nextWards: ActiveWard[] = [];
  for (let i = 0; i < wards.length; i++) {
    if (i !== chosenIdx) {
      nextWards.push(wards[i]);
    } else if (remainingCharges > 0) {
      nextWards.push({
        ...chosen,
        charges: remainingCharges,
        cracked: chosen.cracked || crackedWard,
      });
    }
  }

  return {
    outcome: softened ? 'softened' : 'half_strength',
    scareStrength,
    usedWardId: chosen.id,
    usedWardTier: chosen.tier,
    crackedWard,
    comicEffect: chosen.id === 'ward_pell_odo',
    nextDirectorState: 'Relief',
    nextWards,
  };
}

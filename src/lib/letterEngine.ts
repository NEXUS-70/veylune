import anchorsJson from '../../data/letters/anchors.json' with { type: 'json' };
import fragmentsJson from '../../data/letters/fragments.json' with { type: 'json' };
import {
  GRAMMAR_VOICES,
  type AnchorLetter,
  type GrammarFragment,
  type GrammarFragmentsFile,
  type LetterLength,
  type LetterMeta,
  type LetterMood,
  type LetterPaper,
} from './letterSchema';
import type { Letter } from './supabase';
import { WORLD_SEED, type RoomArchetype } from './world';

export const LORE_CACHE_MAX_ROOMS = 64;

const ANCHORS = anchorsJson as AnchorLetter[];
const FRAGMENTS = fragmentsJson as GrammarFragmentsFile;

const ANCHOR_BY_COORD = new Map<string, AnchorLetter[]>();
for (const anchor of ANCHORS) {
  const key = `${anchor.coords.cx}_${anchor.coords.floor}_${anchor.coords.cz}`;
  const list = ANCHOR_BY_COORD.get(key);
  if (list) list.push(anchor);
  else ANCHOR_BY_COORD.set(key, [anchor]);
}

const ARCHETYPE_PLACE_HINT: Record<RoomArchetype, string> = {
  grand_nave: 'the north nave',
  whisper_gallery: 'the south gallery',
  rotunda_parlor: 'the sunken parlor',
  labyrinth_stacks: 'the tall folio rack',
  twilight_study: 'the cedar desk',
};

const SECOND_READ_MARGINS = [
  'Penciled later in a smaller hand: the wick burned lower than expected.',
  'Underlined lightly: check the brass latch before leaving.',
  'A faint thumbprint of ash sits beside the closing line.',
  'Written upside down along the bottom edge: do not run.',
  'Two dry candle-wax drops seal the corner of the margin.',
  'Faint pencil tally in the gutter: four steps east.',
];

function fnv1a32(text: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function createMulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pickFromFloor(
  list: GrammarFragment[],
  floor: number,
  rng: () => number
): GrammarFragment {
  const eligible = list.filter((f) => floor >= f.floorMin && floor <= f.floorMax);
  const pool = eligible.length > 0 ? eligible : list;
  return pool[Math.floor(rng() * pool.length) % pool.length];
}

function fillContextSlots(
  text: string,
  archetype: RoomArchetype,
  rng: () => number
): string {
  const objects = FRAGMENTS.slots.object;
  const places = FRAGMENTS.slots.place;
  const figures = FRAGMENTS.slots.figure;

  const chosenObject = objects[Math.floor(rng() * objects.length) % objects.length];
  const chosenPlace =
    rng() < 0.55
      ? ARCHETYPE_PLACE_HINT[archetype]
      : places[Math.floor(rng() * places.length) % places.length];
  const chosenFigure = figures[Math.floor(rng() * figures.length) % figures.length];

  return text
    .replaceAll('{object}', chosenObject)
    .replaceAll('{place}', chosenPlace)
    .replaceAll('{figure}', chosenFigure);
}

const PAPER_ROTATION: readonly LetterPaper[] = [
  'parchment',
  'ledger_page',
  'torn_corner',
  'receipt',
  'burnt_edge',
];

export interface PickedLetterContent {
  id: string;
  body: string;
  signature: string | null;
  preferredPlacement?: 'surface' | 'floating';
  meta: LetterMeta;
}

/**
 * Returns immutable story anchors pinned to `(cx, floor, cz)`, if any.
 */
export function getAnchorsAtCoord(cx: number, floor: number, cz: number): AnchorLetter[] {
  return ANCHOR_BY_COORD.get(`${cx}_${floor}_${cz}`) ?? [];
}

/**
 * Generates a deterministic grammar-composed letter for `(cx, floor, cz, slotIdx)`.
 * Same world seed + coords always produces the same letter across reloads.
 */
export function composeDeterministicLetter(
  cx: number,
  floor: number,
  cz: number,
  slotIdx: number,
  archetype: RoomArchetype
): PickedLetterContent {
  const seed = fnv1a32(`${WORLD_SEED}:letter:${cx}:${floor}:${cz}:${slotIdx}`);
  const rng = createMulberry32(seed);

  const voice = GRAMMAR_VOICES[Math.floor(rng() * GRAMMAR_VOICES.length) % GRAMMAR_VOICES.length];
  const deck = FRAGMENTS.voices[voice];

  const opening = pickFromFloor(deck.openings, floor, rng);
  const body = pickFromFloor(deck.bodies, floor, rng);
  const closing = pickFromFloor(deck.closings, floor, rng);

  // Mix lengths (~40% one-liner/short, 40% note, 20% page) + 1-in-12 rare surprise line
  const lenRoll = rng();
  let length: LetterLength = 'note';
  let composed = `${opening.text} ${body.text} ${closing.text}`;
  if (lenRoll < 0.35) {
    length = 'one-liner';
    composed = `${body.text} ${closing.text}`;
  } else if (lenRoll > 0.82) {
    length = 'page';
  }

  if (deck.surprises.length > 0 && rng() < 1 / 12) {
    const surprise = pickFromFloor(deck.surprises, floor, rng);
    composed = `${composed}\n\n${surprise.text}`;
  }

  const finalBody = fillContextSlots(composed, archetype, rng);
  const mood: LetterMood = body.mood;
  const intensity = Math.max(opening.intensity, body.intensity, closing.intensity) as
    | 0
    | 1
    | 2
    | 3;
  const paper: LetterPaper =
    floor <= -3 && rng() < 0.35
      ? 'burnt_edge'
      : rng() < 0.6
        ? deck.defaultPaper
        : PAPER_ROTATION[Math.floor(rng() * PAPER_ROTATION.length) % PAPER_ROTATION.length];

  const margin =
    SECOND_READ_MARGINS[Math.floor(rng() * SECOND_READ_MARGINS.length) % SECOND_READ_MARGINS.length];

  return {
    id: `gram_${cx}_${floor}_${cz}_${slotIdx}`,
    body: finalBody,
    signature: voice,
    meta: {
      isAnchor: false,
      thread: deck.thread,
      voice,
      mood,
      intensity,
      paper,
      length,
      floor,
      secondReadMargin: margin,
    },
  };
}

/**
 * Converts a fixed AnchorLetter into PickedLetterContent preserving all tags & immutability.
 */
export function anchorToPickedContent(anchor: AnchorLetter): PickedLetterContent {
  return {
    id: `anchor_${anchor.id}`,
    body: anchor.text,
    signature: anchor.signature,
    preferredPlacement: anchor.coords.placement,
    meta: {
      anchorId: anchor.id,
      isAnchor: true,
      thread: anchor.thread,
      voice: anchor.voice,
      mood: anchor.mood,
      intensity: anchor.intensity,
      paper: anchor.paper,
      length: anchor.length,
      floor: anchor.coords.floor,
      prereqs: anchor.prereqs,
      secondReadMargin: anchor.secondReadMargin,
    },
  };
}

export function getAllAnchors(): readonly AnchorLetter[] {
  return ANCHORS;
}

export class LruLetterChunkCache {
  private readonly maxEntries: number;
  private readonly map = new Map<string, Letter[]>();

  constructor(maxEntries = LORE_CACHE_MAX_ROOMS) {
    this.maxEntries = maxEntries;
  }

  get size(): number {
    return this.map.size;
  }

  get(key: string): Letter[] | undefined {
    const val = this.map.get(key);
    if (!val) return undefined;
    this.map.delete(key);
    this.map.set(key, val);
    return val;
  }

  set(key: string, value: Letter[]): void {
    if (this.map.has(key)) {
      this.map.delete(key);
    } else if (this.map.size >= this.maxEntries) {
      const oldestKey = this.map.keys().next().value;
      if (oldestKey !== undefined) {
        this.map.delete(oldestKey);
      }
    }
    this.map.set(key, value);
  }

  clear(): void {
    this.map.clear();
  }
}

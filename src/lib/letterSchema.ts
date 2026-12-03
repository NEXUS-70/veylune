export const LETTER_THREADS = [
  'love',
  'friendship',
  'family',
  'grief',
  'betrayal',
  'faith',
  'archive',
  'general',
] as const;

export type LetterThread = (typeof LETTER_THREADS)[number];

export const LETTER_VOICES = [
  'M.',
  'Elara',
  'Archivist IV',
  'The Keeper',
  'Brother Tomas',
  'A Wanderer',
  'Pell',
  'Odo',
  'The Margin Writer',
  'Ines',
  'Wren',
  'N.',
  'L.K.',
  'The Binder',
  'The Seventh Scribe',
] as const;

export type LetterVoice = (typeof LETTER_VOICES)[number];

export const LETTER_MOODS = ['warm', 'eerie', 'sad', 'funny', 'hint'] as const;
export type LetterMood = (typeof LETTER_MOODS)[number];

export const LETTER_PAPERS = [
  'parchment',
  'ledger_page',
  'torn_corner',
  'receipt',
  'telegram',
  'lined_child',
  'burnt_edge',
] as const;
export type LetterPaper = (typeof LETTER_PAPERS)[number];

export const LETTER_LENGTHS = ['one-liner', 'note', 'page', 'long'] as const;
export type LetterLength = (typeof LETTER_LENGTHS)[number];

export interface AnchorCoords {
  cx: number;
  floor: number;
  cz: number;
  placement?: 'surface' | 'floating';
}

export interface LetterMeta {
  anchorId?: string;
  isAnchor?: boolean;
  thread?: LetterThread;
  voice?: LetterVoice;
  mood?: LetterMood;
  intensity?: 0 | 1 | 2 | 3;
  paper?: LetterPaper;
  length?: LetterLength;
  floor?: number;
  prereqs?: string[];
  secondReadMargin?: string;
}

export interface AnchorLetter {
  id: string;
  thread: LetterThread;
  voice: LetterVoice;
  mood: LetterMood;
  intensity: 0 | 1 | 2 | 3;
  floorMin: number;
  floorMax: number;
  prereqs: string[];
  paper: LetterPaper;
  length: LetterLength;
  coords: AnchorCoords;
  text: string;
  signature: string | null;
  secondReadMargin?: string;
  slots?: string[];
  immutable: true;
}

export function validateAnchorLetters(records: unknown): string[] {
  const errors: string[] = [];
  if (!Array.isArray(records)) {
    return ['anchors root must be a JSON array'];
  }

  const seenIds = new Set<string>();
  const seenCoords = new Set<string>();

  records.forEach((raw, idx) => {
    const prefix = `anchor[${idx}]`;
    if (!raw || typeof raw !== 'object') {
      errors.push(`${prefix}: expected object`);
      return;
    }
    const r = raw as Record<string, unknown>;

    if (typeof r.id !== 'string' || !r.id.trim()) {
      errors.push(`${prefix}: invalid id`);
    } else if (seenIds.has(r.id)) {
      errors.push(`${prefix}: duplicate id "${r.id}"`);
    } else {
      seenIds.add(r.id);
    }

    if (!LETTER_THREADS.includes(r.thread as LetterThread)) {
      errors.push(`${prefix}: invalid thread "${String(r.thread)}"`);
    }
    if (!LETTER_VOICES.includes(r.voice as LetterVoice)) {
      errors.push(`${prefix}: invalid voice "${String(r.voice)}"`);
    }
    if (!LETTER_MOODS.includes(r.mood as LetterMood)) {
      errors.push(`${prefix}: invalid mood "${String(r.mood)}"`);
    }
    if (
      typeof r.intensity !== 'number' ||
      !Number.isInteger(r.intensity) ||
      r.intensity < 0 ||
      r.intensity > 3
    ) {
      errors.push(`${prefix}: intensity must be integer 0..3`);
    }
    if (typeof r.floorMin !== 'number' || !Number.isInteger(r.floorMin)) {
      errors.push(`${prefix}: floorMin must be integer`);
    }
    if (typeof r.floorMax !== 'number' || !Number.isInteger(r.floorMax)) {
      errors.push(`${prefix}: floorMax must be integer`);
    }
    if (
      typeof r.floorMin === 'number' &&
      typeof r.floorMax === 'number' &&
      r.floorMin > r.floorMax
    ) {
      errors.push(`${prefix}: floorMin (${r.floorMin}) > floorMax (${r.floorMax})`);
    }
    if (!Array.isArray(r.prereqs) || r.prereqs.some((p) => typeof p !== 'string')) {
      errors.push(`${prefix}: prereqs must be string[]`);
    }
    if (!LETTER_PAPERS.includes(r.paper as LetterPaper)) {
      errors.push(`${prefix}: invalid paper "${String(r.paper)}"`);
    }
    if (!LETTER_LENGTHS.includes(r.length as LetterLength)) {
      errors.push(`${prefix}: invalid length "${String(r.length)}"`);
    }

    if (!r.coords || typeof r.coords !== 'object') {
      errors.push(`${prefix}: missing coords`);
    } else {
      const c = r.coords as Record<string, unknown>;
      if (
        typeof c.cx !== 'number' ||
        !Number.isInteger(c.cx) ||
        typeof c.floor !== 'number' ||
        !Number.isInteger(c.floor) ||
        typeof c.cz !== 'number' ||
        !Number.isInteger(c.cz)
      ) {
        errors.push(`${prefix}: coords.cx, floor, cz must be integers`);
      } else {
        const key = `${c.cx}_${c.floor}_${c.cz}_${String(r.id)}`;
        seenCoords.add(key);
      }
      if (c.placement !== undefined && c.placement !== 'surface' && c.placement !== 'floating') {
        errors.push(`${prefix}: invalid coords.placement`);
      }
    }

    if (typeof r.text !== 'string' || !r.text.trim()) {
      errors.push(`${prefix}: text must be non-empty string`);
    }
    if (r.signature !== null && typeof r.signature !== 'string') {
      errors.push(`${prefix}: signature must be string or null`);
    }
    if (r.secondReadMargin !== undefined && typeof r.secondReadMargin !== 'string') {
      errors.push(`${prefix}: secondReadMargin must be string`);
    }
    if (r.slots !== undefined && (!Array.isArray(r.slots) || r.slots.some((s) => typeof s !== 'string'))) {
      errors.push(`${prefix}: slots must be string[]`);
    }
    if (r.immutable !== true) {
      errors.push(`${prefix}: immutable must be true`);
    }
  });

  if (records.length > 0 && seenCoords.size !== records.length) {
    errors.push('coords tracking mismatch');
  }

  return errors;
}

export const GRAMMAR_VOICES = [
  'M.',
  'Pell',
  'Archivist IV',
  'Elara',
  'Brother Tomas',
  'The Keeper',
  'N.',
  'The Binder',
] as const;
export type GrammarVoice = (typeof GRAMMAR_VOICES)[number];

export interface GrammarFragment {
  id: string;
  mood: LetterMood;
  intensity: 0 | 1 | 2 | 3;
  floorMin: number;
  floorMax: number;
  text: string;
  slots?: string[];
}

export interface VoiceGrammarDeck {
  voice: GrammarVoice;
  thread: LetterThread;
  defaultPaper: LetterPaper;
  openings: GrammarFragment[];
  bodies: GrammarFragment[];
  closings: GrammarFragment[];
  surprises: GrammarFragment[];
}

export interface GrammarFragmentsFile {
  version: number;
  slots: {
    object: string[];
    place: string[];
    figure: string[];
  };
  voices: Record<GrammarVoice, VoiceGrammarDeck>;
}

function validateFragmentList(
  list: unknown,
  label: string,
  minCount: number,
  seenIds: Set<string>,
  errors: string[]
): void {
  if (!Array.isArray(list)) {
    errors.push(`${label}: expected array`);
    return;
  }
  if (list.length < minCount) {
    errors.push(`${label}: expected at least ${minCount} items, got ${list.length}`);
  }
  list.forEach((raw, idx) => {
    const p = `${label}[${idx}]`;
    if (!raw || typeof raw !== 'object') {
      errors.push(`${p}: expected object`);
      return;
    }
    const r = raw as Record<string, unknown>;
    if (typeof r.id !== 'string' || !r.id.trim()) {
      errors.push(`${p}: invalid id`);
    } else if (seenIds.has(r.id)) {
      errors.push(`${p}: duplicate id "${r.id}"`);
    } else {
      seenIds.add(r.id);
    }
    if (!LETTER_MOODS.includes(r.mood as LetterMood)) {
      errors.push(`${p}: invalid mood "${String(r.mood)}"`);
    }
    if (
      typeof r.intensity !== 'number' ||
      !Number.isInteger(r.intensity) ||
      r.intensity < 0 ||
      r.intensity > 3
    ) {
      errors.push(`${p}: intensity must be 0..3`);
    }
    if (typeof r.floorMin !== 'number' || !Number.isInteger(r.floorMin)) {
      errors.push(`${p}: floorMin must be integer`);
    }
    if (typeof r.floorMax !== 'number' || !Number.isInteger(r.floorMax)) {
      errors.push(`${p}: floorMax must be integer`);
    }
    if (
      typeof r.floorMin === 'number' &&
      typeof r.floorMax === 'number' &&
      r.floorMin > r.floorMax
    ) {
      errors.push(`${p}: floorMin > floorMax`);
    }
    if (typeof r.text !== 'string' || !r.text.trim()) {
      errors.push(`${p}: empty text`);
    }
    if (r.slots !== undefined && (!Array.isArray(r.slots) || r.slots.some((s) => typeof s !== 'string'))) {
      errors.push(`${p}: slots must be string[]`);
    }
  });
}

export function validateGrammarFragments(data: unknown): string[] {
  const errors: string[] = [];
  if (!data || typeof data !== 'object') {
    return ['fragments root must be an object'];
  }
  const root = data as Record<string, unknown>;
  if (typeof root.version !== 'number') {
    errors.push('fragments.version must be a number');
  }
  const slots = root.slots as Record<string, unknown> | undefined;
  if (!slots || typeof slots !== 'object') {
    errors.push('fragments.slots missing');
  } else {
    for (const k of ['object', 'place', 'figure']) {
      if (!Array.isArray(slots[k]) || (slots[k] as unknown[]).length < 4) {
        errors.push(`fragments.slots.${k} must have at least 4 entries`);
      }
    }
  }
  const voices = root.voices as Record<string, unknown> | undefined;
  if (!voices || typeof voices !== 'object') {
    errors.push('fragments.voices missing');
    return errors;
  }

  const seenIds = new Set<string>();
  for (const voiceName of GRAMMAR_VOICES) {
    const deck = voices[voiceName] as Record<string, unknown> | undefined;
    if (!deck || typeof deck !== 'object') {
      errors.push(`voices["${voiceName}"] missing`);
      continue;
    }
    if (deck.voice !== voiceName) {
      errors.push(`voices["${voiceName}"].voice mismatch`);
    }
    if (!LETTER_THREADS.includes(deck.thread as LetterThread)) {
      errors.push(`voices["${voiceName}"].thread invalid`);
    }
    if (!LETTER_PAPERS.includes(deck.defaultPaper as LetterPaper)) {
      errors.push(`voices["${voiceName}"].defaultPaper invalid`);
    }
    validateFragmentList(deck.openings, `${voiceName}.openings`, 40, seenIds, errors);
    validateFragmentList(deck.bodies, `${voiceName}.bodies`, 60, seenIds, errors);
    validateFragmentList(deck.closings, `${voiceName}.closings`, 30, seenIds, errors);
    if (deck.surprises !== undefined) {
      validateFragmentList(deck.surprises, `${voiceName}.surprises`, 1, seenIds, errors);
    }
  }

  return errors;
}

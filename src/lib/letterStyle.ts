import type { LetterPaper, LetterVoice } from './letterSchema';
import type { Letter } from './supabase';

export interface PaperStyle {
  id: LetterPaper;
  label: string;
  bg: string;
  borderColor: string;
  patternCss: string;
  boxShadow: string;
  clipPath?: string;
  maxWidthClass: string;
}

export interface LetterLook {
  paper: PaperStyle;
  inkColor: string;
  inkName: string;
  fontFamily: string;
  fontName: string;
  sealColor: string;
  depthLevel: number;
  shakeIntensity: number;
  lineTilts: number[];
}

const PAPER_STYLES: Record<LetterPaper, PaperStyle> = {
  parchment: {
    id: 'parchment',
    label: 'Aged Parchment',
    bg: '#e6d8b9',
    borderColor: '#9e8244',
    patternCss:
      'radial-gradient(circle at 20% 15%, rgba(255,250,236,0.45), transparent 55%), radial-gradient(circle at 82% 85%, rgba(120,86,44,0.18), transparent 50%)',
    boxShadow: 'inset 0 0 28px rgba(86, 61, 30, 0.28), 0 24px 64px rgba(0,0,0,0.85)',
    maxWidthClass: 'max-w-2xl',
  },
  ledger_page: {
    id: 'ledger_page',
    label: 'Ruled Ledger Sheet',
    bg: '#ebe5d5',
    borderColor: '#7b6c55',
    patternCss:
      'linear-gradient(90deg, transparent 46px, rgba(162, 54, 54, 0.28) 47px, transparent 48px), repeating-linear-gradient(to bottom, transparent 0px, transparent 31px, rgba(64, 78, 108, 0.16) 32px)',
    boxShadow: 'inset 0 0 20px rgba(45, 38, 28, 0.18), 0 24px 64px rgba(0,0,0,0.85)',
    maxWidthClass: 'max-w-2xl',
  },
  torn_corner: {
    id: 'torn_corner',
    label: 'Torn Folio Corner',
    bg: '#ddd0b3',
    borderColor: '#8d7548',
    patternCss:
      'radial-gradient(circle at 85% 15%, rgba(72, 52, 28, 0.18), transparent 40%)',
    boxShadow: 'inset 0 0 24px rgba(68, 48, 24, 0.26), 0 24px 64px rgba(0,0,0,0.85)',
    clipPath: 'polygon(0 0, 92% 0, 100% 9%, 100% 100%, 4% 100%, 0 94%)',
    maxWidthClass: 'max-w-xl',
  },
  receipt: {
    id: 'receipt',
    label: 'Clerical Slip',
    bg: '#efe9da',
    borderColor: '#867862',
    patternCss:
      'repeating-linear-gradient(to bottom, transparent 0px, transparent 27px, rgba(96, 86, 68, 0.11) 28px)',
    boxShadow: 'inset 0 0 18px rgba(70, 56, 38, 0.16), 0 24px 64px rgba(0,0,0,0.85)',
    maxWidthClass: 'max-w-md',
  },
  burnt_edge: {
    id: 'burnt_edge',
    label: 'Scorched Parchment',
    bg: '#cbb999',
    borderColor: '#4c2c1c',
    patternCss:
      'radial-gradient(circle at 92% 10%, rgba(28, 14, 8, 0.42), transparent 36%), radial-gradient(circle at 10% 88%, rgba(24, 12, 7, 0.38), transparent 38%)',
    boxShadow: 'inset 0 0 44px rgba(24, 10, 4, 0.65), 0 24px 64px rgba(0,0,0,0.9)',
    clipPath: 'polygon(1% 0, 97% 1%, 100% 96%, 94% 100%, 0 98%)',
    maxWidthClass: 'max-w-2xl',
  },
  telegram: {
    id: 'telegram',
    label: 'Dispatch Slip',
    bg: '#d7dfe2',
    borderColor: '#5f6f78',
    patternCss:
      'linear-gradient(to bottom, rgba(58, 78, 92, 0.12) 0px, transparent 48px)',
    boxShadow: 'inset 0 0 22px rgba(32, 46, 56, 0.2), 0 24px 64px rgba(0,0,0,0.85)',
    maxWidthClass: 'max-w-lg',
  },
  lined_child: {
    id: 'lined_child',
    label: 'Lined Notebook Page',
    bg: '#f2ebd9',
    borderColor: '#6f8799',
    patternCss:
      'repeating-linear-gradient(to bottom, transparent 0px, transparent 30px, rgba(72, 124, 168, 0.22) 31px)',
    boxShadow: 'inset 0 0 18px rgba(74, 62, 44, 0.14), 0 24px 64px rgba(0,0,0,0.85)',
    maxWidthClass: 'max-w-xl',
  },
};

const INK_PALETTE = [
  { name: 'iron_gall', color: '#241a14' },
  { name: 'indigo', color: '#1b2644' },
  { name: 'dried_crimson', color: '#5b1b22' },
  { name: 'graphite', color: '#39373d' },
  { name: 'soot', color: '#151318' },
] as const;

const HANDWRITING_FONTS = [
  {
    name: 'formal_serif',
    stack: "'Georgia', 'Palatino Linotype', 'Book Antiqua', serif",
  },
  {
    name: 'cursive_script',
    stack: "'Segoe Script', 'Bradley Hand', 'Apple Chancery', 'Brush Script MT', cursive",
  },
  {
    name: 'quirky_hand',
    stack: "'Lucida Handwriting', 'Chalkboard SE', 'Comic Sans MS', cursive",
  },
  {
    name: 'clerk_mono',
    stack: "'Courier New', 'Lucida Console', 'Liberation Mono', monospace",
  },
] as const;

function hashString(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

const VOICE_FONT_MAP: Partial<Record<LetterVoice, number>> = {
  'M.': 0,
  Elara: 1,
  'The Seventh Scribe': 1,
  Ines: 1,
  Wren: 2,
  Pell: 2,
  Odo: 2,
  'The Margin Writer': 2,
  'Archivist IV': 3,
  'The Keeper': 3,
  'L.K.': 3,
  'Brother Tomas': 0,
  'A Wanderer': 0,
  'N.': 0,
  'The Binder': 1,
};

const PAPER_ROTATION: readonly LetterPaper[] = [
  'parchment',
  'ledger_page',
  'torn_corner',
  'receipt',
  'burnt_edge',
];

/**
 * Resolves tactile visual styling (paper, ink, handwriting font, seal, and depth shakiness)
 * deterministically from a letter's metadata or ID/coords.
 */
export function resolveLetterLook(letter: Letter): LetterLook {
  const h = hashString(`${letter.id}:${letter.signature ?? ''}:${letter.chunk_x}:${letter.chunk_z}`);
  const paperId: LetterPaper =
    letter.meta?.paper ?? PAPER_ROTATION[h % PAPER_ROTATION.length];
  const paper = PAPER_STYLES[paperId] ?? PAPER_STYLES.parchment;

  const voice = letter.meta?.voice ?? (letter.signature as LetterVoice | undefined);
  const fontIdx =
    voice && VOICE_FONT_MAP[voice] !== undefined
      ? VOICE_FONT_MAP[voice]!
      : (h >>> 3) % HANDWRITING_FONTS.length;
  const font = HANDWRITING_FONTS[fontIdx];

  let inkIdx = (h >>> 7) % INK_PALETTE.length;
  if (paperId === 'burnt_edge' || letter.meta?.mood === 'eerie') {
    inkIdx = letter.meta?.intensity && letter.meta.intensity >= 2 ? 2 : 4;
  } else if (voice === 'Elara' || voice === 'M.') {
    inkIdx = voice === 'Elara' ? 1 : 0;
  } else if (voice === 'The Seventh Scribe' || letter.meta?.paper === 'torn_corner') {
    inkIdx = 3;
  }
  const ink = INK_PALETTE[inkIdx];

  const sealColor =
    paperId === 'burnt_edge'
      ? '#4e1616'
      : ink.name === 'indigo'
        ? '#263459'
        : '#6e1e26';

  const depthLevel = Math.abs(letter.meta?.floor ?? letter.chunk_y ?? 0);
  const intensity = letter.meta?.intensity ?? 0;
  const shakeIntensity = Math.min(1, depthLevel * 0.16 + intensity * 0.14);

  const lineCount = Math.max(3, Math.min(12, letter.body.split('\n').length + 2));
  const lineTilts: number[] = [];
  for (let i = 0; i < lineCount; i++) {
    const sign = ((h >>> i) & 1) === 0 ? 1 : -1;
    const mag = (0.12 + ((h >>> ((i * 2) % 24)) & 3) * 0.12) * shakeIntensity;
    lineTilts.push(Number((sign * mag).toFixed(2)));
  }

  return {
    paper,
    inkColor: ink.color,
    inkName: ink.name,
    fontFamily: font.stack,
    fontName: font.name,
    sealColor,
    depthLevel,
    shakeIntensity: Number(shakeIntensity.toFixed(2)),
    lineTilts,
  };
}

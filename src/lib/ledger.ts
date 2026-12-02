import { getAllAnchors } from './letterEngine';
import type { AnchorLetter, LetterThread } from './letterSchema';

export type HintStrength = 'off' | 'soft' | 'strong';

export interface LedgerThreadSpec {
  thread: LetterThread;
  title: string;
  subtitle: string;
  handFont: string;
  softHint: string;
}

export const LEDGER_THREADS: readonly LedgerThreadSpec[] = [
  {
    thread: 'love',
    title: 'M. & Elara',
    subtitle: 'Unsent postscripts and brass spectacles',
    handFont: "'Georgia', 'Palatino Linotype', serif",
    softHint:
      'Begin at the origin table (0, 0), then follow Elara’s wax and ribbon marks eastward.',
  },
  {
    thread: 'friendship',
    title: 'Pell & Odo',
    subtitle: 'Peppermint wrappers and crooked margins',
    handFont: "'Lucida Handwriting', 'Chalkboard SE', cursive",
    softHint:
      'Look near tea tables and parlor benches just north or east of the origin hall.',
  },
  {
    thread: 'family',
    title: 'Ines & Wren',
    subtitle: 'Blue ribbons tied to upper balusters',
    handFont: "'Segoe Script', 'Bradley Hand', cursive",
    softHint:
      'Search western desks on floor 0 for a lined sheet, then trace landings upward.',
  },
  {
    thread: 'grief',
    title: 'N.',
    subtitle: 'Cold teacups beside a plum velvet chair',
    handFont: "'Georgia', 'Palatino Linotype', serif",
    softHint:
      'Visit quiet corners south of the origin nave and sit without haste.',
  },
  {
    thread: 'betrayal',
    title: 'The Binder',
    subtitle: 'Velvet sleeves and voided receipts',
    handFont: "'Segoe Script', 'Bradley Hand', cursive",
    softHint:
      'Beware offers of comfort in the cold stacks below floor zero.',
  },
  {
    thread: 'faith',
    title: 'Brother Tomas',
    subtitle: 'Scorched vows and blackened key teeth',
    handFont: "'Georgia', 'Palatino Linotype', serif",
    softHint:
      'Follow the scent of lamp oil east of the origin hall and down toward the burned stacks.',
  },
];

export interface LedgerThreadView {
  spec: LedgerThreadSpec;
  discoveredAnchors: AnchorLetter[];
  totalAnchors: number;
  lines: string[];
  hintText: string | null;
}

export function buildLedgerThreadView(
  spec: LedgerThreadSpec,
  readAnchorIds: readonly string[],
  customLines: readonly string[] | undefined,
  hintStrength: HintStrength
): LedgerThreadView {
  const allForThread = getAllAnchors().filter((a) => a.thread === spec.thread);
  const readSet = new Set(readAnchorIds);
  const discoveredAnchors = allForThread.filter((a) => readSet.has(a.id));
  const nextAnchor = allForThread.find((a) => !readSet.has(a.id));

  let hintText: string | null = null;
  if (hintStrength === 'soft') {
    hintText = nextAnchor
      ? spec.softHint
      : 'Every anchored page in this thread has been entered into the Ledger.';
  } else if (hintStrength === 'strong') {
    if (nextAnchor) {
      const c = nextAnchor.coords;
      hintText = `Next lead (${nextAnchor.voice}): chunk (${c.cx}, ${c.cz}), floor ${c.floor} — ${nextAnchor.paper.replace('_', ' ')}.`;
    } else {
      hintText = 'All anchored pages for this thread are recorded.';
    }
  }

  return {
    spec,
    discoveredAnchors,
    totalAnchors: allForThread.length,
    lines: customLines ? [...customLines] : [],
    hintText,
  };
}

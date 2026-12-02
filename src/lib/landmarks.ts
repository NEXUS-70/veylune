import { isWellColumn } from './stairs';
import { hash2D } from './world';

export type LandmarkSetPieceKind =
  | 'burned_reading_room'
  | 'clock_floor_13_chimes'
  | 'letter_cathedral';

export interface LandmarkSpec {
  floor: number;
  kind: LandmarkSetPieceKind;
  title: string;
  description: string;
  chimeCount?: number;
}

export type EchoRoomKind =
  | 'childs_desk'
  | 'locked_study'
  | 'mended_tea_corner'
  | 'ink_vat_alcove'
  | 'violin_loft'
  | 'mirror_alcove';

export interface EchoRoomSpec {
  kind: EchoRoomKind;
  title: string;
  authorNote: string;
  voice: 'Wren' | 'The Keeper' | 'Pell' | 'The Binder' | 'Elara' | 'M.';
}

const ECHO_ROOM_POOL: readonly EchoRoomSpec[] = [
  {
    kind: 'childs_desk',
    title: "Child's Desk",
    authorNote:
      'A low desk scarred with crayon tallies and three tiny wooden blocks stacked beside an unbent nib. Someone knees-high sat here learning how not to drip wax.',
    voice: 'Wren',
  },
  {
    kind: 'locked_study',
    title: 'Locked Study',
    authorNote:
      'Wrought-iron bars divide the corner bay where two ledger keys still hang inside the grate—just out of finger’s reach.',
    voice: 'The Keeper',
  },
  {
    kind: 'mended_tea_corner',
    title: 'Mended Tea Corner',
    authorNote:
      'Two unmatched cups wait on a velvet tray. One peppermint wrapper lies folded into a tiny boat beside the cold teapot.',
    voice: 'Pell',
  },
  {
    kind: 'ink_vat_alcove',
    title: 'Ink Vat Alcove',
    authorNote:
      'Copper-hooped casks smell of wet iron gall and rain. Fresh drops dot the skirting board like paused footsteps.',
    voice: 'The Binder',
  },
  {
    kind: 'violin_loft',
    title: 'Silent Music Stand',
    authorNote:
      'A brass lectern holds four staves without notes—only dynamic markings: piano, pianissimo, hush.',
    voice: 'Elara',
  },
  {
    kind: 'mirror_alcove',
    title: 'Brass Frame Alcove',
    authorNote:
      'A tall empty gilt frame leans against stone, its glass long pried out, leaving only the dusty outline of another room.',
    voice: 'M.',
  },
];

/**
 * Returns one of 3 hand-built set pieces on every 7th floor (`±7, ±14, ±21, ...`).
 * - Floor -7 (negative odd 7th): Burned Reading Room
 * - Floor +7 (positive odd 7th): Clock Floor with 13 chimes
 * - Floors ±14 (even 7th): Letter Cathedral
 */
export function getSeventhFloorLandmark(floorInput: number): LandmarkSpec | null {
  const floor = Math.trunc(floorInput);
  if (floor === 0 || Math.abs(floor) % 7 !== 0) return null;

  const mult = Math.abs(floor) / 7;
  if (mult % 2 === 0) {
    return {
      floor,
      kind: 'letter_cathedral',
      title: 'Letter Cathedral',
      description:
        'Vaulted gothic choir ribs rise 9.2 meters over stone pews stacked with thousands of folded, ribbon-tied letters.',
    };
  }
  if (floor < 0) {
    return {
      floor,
      kind: 'burned_reading_room',
      title: 'Burned Reading Room (Set Piece)',
      description:
        'Charred timber ribs collapse over an ember-lit central lectern where black soot stains the limestone piers.',
    };
  }
  return {
    floor,
    kind: 'clock_floor_13_chimes',
    title: 'Clock Floor · Thirteen Chimes',
    description:
      'An immense brass gearwheel crowns the floor surrounded by thirteen tubular chime bells counting a missing hour.',
    chimeCount: 13,
  };
}

/**
 * Deterministically turns ~1 in 8 non-spine rooms into a small authored Echo Room (`12.5%` rate).
 */
export function getEchoRoomAt(
  cx: number,
  floor: number,
  cz: number
): EchoRoomSpec | null {
  if ((cx === 0 && cz === 0) || (cx === 1 && cz === 0)) return null;
  if (isWellColumn(cx, cz)) return null;
  if (getSeventhFloorLandmark(floor) && cx === 0 && cz === 0) return null;

  const roll = hash2D(cx, cz, 975, floor);
  if (roll < 0.875) return null;

  const pickIdx =
    Math.floor(hash2D(cx, cz, 976, floor) * ECHO_ROOM_POOL.length) % ECHO_ROOM_POOL.length;
  return ECHO_ROOM_POOL[pickIdx];
}

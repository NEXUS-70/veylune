import { createControlsOrientationLetter } from './firstFifteen';
import { getFloorProfile } from './floorProfile';
import { getEchoRoomAt } from './landmarks';
import {
  LruLetterChunkCache,
  anchorToPickedContent,
  composeDeterministicLetter,
  getAnchorsAtCoord,
  type PickedLetterContent,
} from './letterEngine';
import type { Letter } from './supabase';
import { CHUNK_SIZE, getChunkLayout, hash2D } from './world';

const loreChunkCache = new LruLetterChunkCache(64);

/** Returns the number of cached lore chunks (used by F3 debug overlay). */
export function getLoreChunkCacheSize(): number {
  return loreChunkCache.size;
}

/** Clears the LRU lore cache (useful for deterministic reload verification). */
export function clearLoreChunkCache(): void {
  loreChunkCache.clear();
}

/**
 * Deterministically populates 1-2 lore letters in each room:
 * immutable story anchors at fixed coordinates first, grammar-composed letters for the rest.
 */
export function getLoreLettersForChunk(cx: number, cz: number, floor = 0): Letter[] {
  const key = `${cx}_${floor}_${cz}`;
  const cached = loreChunkCache.get(key);
  if (cached) return cached;

  const layout = getChunkLayout(cx, cz, floor);
  const anchors = getAnchorsAtCoord(cx, floor, cz);
  const echo = getEchoRoomAt(cx, floor, cz);
  const profile = getFloorProfile(floor);
  let baseCount: number;
  if (floor === 0) {
    baseCount = cx === 0 && cz === 0 ? 2 : hash2D(cx, cz, 701) > 0.35 ? 1 : 2;
  } else if (profile.rule === 'Hush') {
    baseCount = 0;
  } else {
    const roll = hash2D(cx, cz, 701 + floor * 13);
    baseCount =
      roll < profile.letterRarityMultiplier * 0.42
        ? 2
        : roll < profile.letterRarityMultiplier * 0.92
          ? 1
          : 0;
  }
  const count = Math.max(baseCount, anchors.length, echo ? 1 : 0);

  const pickedList: PickedLetterContent[] = [];
  for (let i = 0; i < anchors.length; i++) {
    pickedList.push(anchorToPickedContent(anchors[i]));
  }
  for (let i = pickedList.length; i < count; i++) {
    if (cx === 0 && cz === 0 && floor === 0 && i === 1) {
      pickedList.push(createControlsOrientationLetter(cx, cz));
    } else if (i === pickedList.length && anchors.length === 0 && echo) {
      pickedList.push({
        id: `echo_${cx}_${floor}_${cz}_${echo.kind}`,
        body: `${echo.title}\n\n${echo.authorNote}`,
        signature: `${echo.voice} · Echo Margin`,
        preferredPlacement: 'surface',
        meta: {
          thread: profile.threads[0] ?? 'archive',
          voice: echo.voice,
          mood: 'eerie',
          intensity: 1,
          paper: 'torn_corner',
          length: 'note',
        },
      });
    } else {
      pickedList.push(composeDeterministicLetter(cx, floor, cz, i, layout.archetype));
    }
  }

  const letters: Letter[] = [];
  for (let i = 0; i < pickedList.length; i++) {
    const picked = pickedList[i];
    let pos: [number, number, number];
    let rot: [number, number, number];
    let placementType: 'surface' | 'floating';

    const wantSurface =
      picked.preferredPlacement === 'surface' ||
      (picked.preferredPlacement !== 'floating' && i === 0);

    if (wantSurface && layout.desks.length > 0) {
      const d = layout.desks[i % layout.desks.length];
      const cos = Math.cos(d.rotY);
      const sin = Math.sin(d.rotY);
      const ox = -0.35 + i * 0.28;
      const oz = 0.22;
      pos = [
        layout.worldX + d.localX + ox * cos + oz * sin,
        floor * 9.2 + 0.945,
        layout.worldZ + d.localZ - ox * sin + oz * cos,
      ];
      rot = [-Math.PI / 2, d.rotY + 0.18, 0];
      placementType = 'surface';
    } else {
      const angle = hash2D(cx, cz, 740 + i + floor * 17) * Math.PI * 2;
      const dist = 2.4 + hash2D(cx, cz, 760 + i + floor * 19) * 3.1;
      pos = [
        layout.worldX + Math.cos(angle) * dist,
        floor * 9.2 + 1.42 + hash2D(cx, cz, 780 + i + floor * 23) * 0.55,
        layout.worldZ + Math.sin(angle) * dist,
      ];
      rot = [0, angle + Math.PI, 0];
      placementType = 'floating';
    }

    letters.push({
      id: picked.id,
      chunk_x: cx,
      chunk_y: floor,
      chunk_z: cz,
      pos_x: pos[0],
      pos_y: pos[1],
      pos_z: pos[2],
      rot_x: rot[0],
      rot_y: rot[1],
      rot_z: rot[2],
      placement_type: placementType,
      body: picked.body,
      signature: picked.signature,
      created_at: '1904-11-02T00:00:00Z',
      expires_at: null,
      meta: picked.meta,
    });
  }

  loreChunkCache.set(key, letters);
  return letters;
}

/** Secret letter silently spawned when a player extinguishes EVERY light in a room. */
export function createDarknessVigilLetter(cx: number, cz: number): Letter {
  const worldX = cx * CHUNK_SIZE;
  const worldZ = cz * CHUNK_SIZE;
  return {
    id: `secret_darkness_${cx}_${cz}`,
    chunk_x: cx,
    chunk_y: 0,
    chunk_z: cz,
    pos_x: worldX,
    pos_y: 1.55,
    pos_z: worldZ + 1.8,
    rot_x: 0,
    rot_y: 0,
    rot_z: 0,
    placement_type: 'floating',
    body: `THE HALL REMEMBERS IN THE DARK\n\nYou snuffed out every flame in sector (${cx}, ${cz}).\n\nListen closely: Veylune was not built to hold books. It was built to hold the hours people refused to let end—the unanswered apologies, the names whispered into empty rooms, the brief five-second cracks where something beneath the floor looks up.\n\nIf you wish to read the final entry, return to the western shelf of origin (0, 0): fourth row from the bottom, seventh book from the left.`,
    signature: 'The Unseen Archivist',
    created_at: '1904-11-02T00:00:00Z',
    expires_at: null,
  };
}

/** Secret letter silently spawned when a player sits in a chair with their lantern off for 6s. */
export function createSilentSeatLetter(
  x: number,
  y: number,
  z: number,
  cx: number,
  cz: number
): Letter {
  return {
    id: `secret_seat_${cx}_${cz}`,
    chunk_x: cx,
    chunk_y: 0,
    chunk_z: cz,
    pos_x: x,
    pos_y: y,
    pos_z: z,
    rot_x: 0,
    rot_y: 0,
    rot_z: 0,
    placement_type: 'floating',
    body: `YOU WAITED IN THE DARK\n\nI knew someone would eventually sit still long enough to hear me.\n\nDo not be afraid of the black figure beneath the arch, or the eyes between the spines—they are only echoes of the ones who kept walking when they should have stayed.\n\nWhenever the library burns for five seconds, do not run. Keep your lantern close, and let it pass.`,
    signature: 'Elara',
    created_at: '1904-11-02T00:00:00Z',
    expires_at: null,
  };
}

/** Special secret book content for the hidden Forbidden Volume in Origin Hall (0,0). */
export const FORBIDDEN_BOOK_KEY = '0_0_shelf_0_sp_r3_c6';
export const FORBIDDEN_BOOK_DATA = {
  title: 'The Thirteenth Ledger (Do Not Open)',
  author: 'The Seventh Scribe',
  content: `You found the gap behind the fourth shelf.\n\nDo not mistake the warmth of your lantern for safety. Veylune is not a ruin—it is an unmailed postscript. Every corridor was stacked to keep one final sentence from drying before its recipient arrived.\n\nWrite gently in the margins. Whatever reads over your shoulder remembers your handwriting.`,
};

import type { Letter } from './supabase';
import { CHUNK_SIZE, getChunkLayout, hash2D } from './world';

interface LoreTemplate {
  body: string;
  signature: string | null;
}

const LORE_POOL: LoreTemplate[] = [
  // Broken love
  {
    body: `Elara,\n\nI waited by the second desk until the wax drowned the brass tray. You promised you would meet me before the chandeliers went cold, yet the corridor where we first spoke no longer leads back to the same arch.\n\nIf you ever find a quiet chair in the dark, sit down, put out your lantern, and wait a few breaths. Some letters only arrive when you stop looking for them.`,
    signature: 'M.',
  },
  {
    body: `She left her spectacles in the lower drawer and walked south without a light. I followed the sound of her footsteps for forty rooms. Every time I turned a corner, only a black silhouette stood beneath the archway—and the instant I raised my lantern, the hall was empty again.`,
    signature: 'Unsigned',
  },
  {
    body: `We carved our initials into the fourth pillar of the eastern nave. Yesterday I returned to see them. The stone was smooth, older than the dust on my boots, as if neither of us had ever been born.`,
    signature: 'E.V.',
  },

  // Things that shouldn't exist
  {
    body: `ARCHIVE LOG — ENTRY 00\n\nCount the shelves in the Grand Nave again. There are four bays on the map, yet the shadows belong to five. Do not read a book whose ink is still wet. Do not trust a wall that feels warm when every candle has been snuffed out.`,
    signature: 'The Keeper',
  },
  {
    body: `There is a door between two rooms that does not open onto a corridor. For five seconds last night the air smelled of iron and sulfur, the stone turned red as a furnace, and tall horned things stood inside the arches staring at me.\n\nThen the chandelier flickered once, and the dust settled as though nothing had happened. Nobody believes me, because the scorch marks vanish with the fire.`,
    signature: 'Brother Tomas',
  },
  {
    body: `I counted thirteen chimes from a clock that does not exist anywhere in Veylune. On the thirteenth stroke, the eyes opened between the upper shelves—dozens of them, pale and unblinking. If you see them in the dark, look straight at them. They hate being witnessed.`,
    signature: 'A Wanderer',
  },

  // Hauntings & Mystery clues (unguided tasks)
  {
    body: `To whoever carries the spiked cage lantern:\n\nThe archive hides its true pages from bright rooms. Whenever a hall feels watched, snuff out every last flame inside it—the chandelier above, the sconces, the desk candles, the standing iron. Only in complete darkness does the room confess what it stole.`,
    signature: 'Archivist IV',
  },
  {
    body: `I hid the final ledger where no casual hand would pull it. Return to the origin hall (0, 0), find the first shelf on the western side, count four rows up from the floor, and pull the seventh spine from the left.\n\nDo not erase what I wrote there.`,
    signature: 'The Seventh Scribe',
  },
  {
    body: `Sometimes the chains overhead rattle even though there is no wind down here. I thought it was only old iron settling, until I looked up and saw a hand gripping the links just above the dark.`,
    signature: 'Anonymous',
  },
  {
    body: `A skull sits on the corner desk three rooms north of origin. When I passed it an hour ago, it was facing the wall. Just now, it was facing me.`,
    signature: 'L.K.',
  },
  {
    body: `You cannot leave Veylune by walking backward. Every room remembers what you touch—every drawer you leave open, every flame you extinguish, every word you carve into a shelf stays that way forever for the next soul who wanders through.`,
    signature: 'The Margin Writer',
  },
  {
    body: `I loved someone who existed only in the letters we left on the same table. One winter they stopped replying. Every week I still sit in the plum chair, lower my light, and listen to the dark until my heart slows down.`,
    signature: 'N.',
  },
];

const loreChunkCache = new Map<string, Letter[]>();

/** Returns the number of cached lore chunks (used by F3 debug overlay). */
export function getLoreChunkCacheSize(): number {
  return loreChunkCache.size;
}

/** Deterministically populates 1-2 atmospheric lore letters in each room. */
export function getLoreLettersForChunk(cx: number, cz: number): Letter[] {
  const key = `${cx}_${cz}`;
  const cached = loreChunkCache.get(key);
  if (cached) return cached;

  const layout = getChunkLayout(cx, cz);
  const letters: Letter[] = [];

  const count = cx === 0 && cz === 0 ? 2 : hash2D(cx, cz, 701) > 0.35 ? 1 : 2;

  for (let i = 0; i < count; i++) {
    const pickIdx =
      cx === 0 && cz === 0
        ? i === 0
          ? 0
          : 6
        : Math.floor(hash2D(cx, cz, 710 + i) * LORE_POOL.length);
    const tpl = LORE_POOL[pickIdx % LORE_POOL.length];

    let pos: [number, number, number];
    let rot: [number, number, number];
    let placementType: 'surface' | 'floating';

    if (i === 0 && layout.desks.length > 0) {
      const d = layout.desks[0];
      const cos = Math.cos(d.rotY);
      const sin = Math.sin(d.rotY);
      const ox = -0.35;
      const oz = 0.22;
      pos = [
        layout.worldX + d.localX + ox * cos + oz * sin,
        0.945,
        layout.worldZ + d.localZ - ox * sin + oz * cos,
      ];
      rot = [-Math.PI / 2, d.rotY + 0.18, 0];
      placementType = 'surface';
    } else {
      const angle = hash2D(cx, cz, 740 + i) * Math.PI * 2;
      const dist = 2.4 + hash2D(cx, cz, 760 + i) * 3.1;
      pos = [
        layout.worldX + Math.cos(angle) * dist,
        1.42 + hash2D(cx, cz, 780 + i) * 0.55,
        layout.worldZ + Math.sin(angle) * dist,
      ];
      rot = [0, angle + Math.PI, 0];
      placementType = 'floating';
    }

    letters.push({
      id: `lore_${key}_${i}`,
      chunk_x: cx,
      chunk_y: 0,
      chunk_z: cz,
      pos_x: pos[0],
      pos_y: pos[1],
      pos_z: pos[2],
      rot_x: rot[0],
      rot_y: rot[1],
      rot_z: rot[2],
      placement_type: placementType,
      body: tpl.body,
      signature: tpl.signature,
      created_at: '1904-11-02T00:00:00Z',
      expires_at: null,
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
  title: 'The Thirteenth Hour of Veylune',
  author: 'The Seventh Scribe · Sealed Chapter',
  content: `You found the spine that was never catalogued.\n\nEvery five-second inferno is a memory of the night the original library burned before the first stone of Veylune was ever laid. The shadows standing under the arches are the readers who never stepped outside.\n\nNothing you change here is ever undone. Every light you extinguish, every drawer you leave open, every book you rewrite, and every letter you release becomes part of the archive forever.\n\nLeave something honest behind before you go.`,
};
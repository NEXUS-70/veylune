import type { PickedLetterContent } from './letterEngine';
import type { LetterThread } from './letterSchema';
import type { Letter } from './supabase';
import { CHUNK_SIZE, getChunkLayout } from './world';

export interface PlaqueDefinition {
  id: string;
  cx: number;
  cz: number;
  thread: LetterThread;
  ledgerLine: string;
  subtitle: string;
}

export const FIRST_FORK_PLAQUE: PlaqueDefinition = {
  id: 'first_stair_fork',
  cx: 1,
  cz: 0,
  thread: 'archive',
  ledgerLine:
    'Room (1, 0): Two stairways branch east — brass rails climb toward Act I above; cold iron drops into Act II below.',
  subtitle: '[Brass plaque: Stairs Up (Act I) · Stairs Down (Act II)]',
};

/**
 * In-voice orientation sheet left beside M.'s first letter in Room (0, 0).
 * Replaces a dry tutorial popup while teaching every movement and Ledger key.
 */
export function createControlsOrientationLetter(
  cx: number,
  cz: number
): PickedLetterContent {
  return {
    id: `lore_${cx}_0_${cz}_orientation`,
    body: [
      'If you woke with wax on your cuffs and no memory of signing the register, keep this folded inside your palm:',
      'Walk the aisles slowly (W A S D). Hold Shift only if you must outrun a draught, and crouch (C) under fallen timber—running rings the dust like a bell.',
      'Your tallow candle (F) buys warmth and clears shadows, though darkness hides you better when something passes close. Look closely and press E to lift letters, inspect plaques, relight sconces, or sit.',
      'Your Ledger of Hours (L) records what you piece together. Should you leave a note of your own on wood or paper, right-click where the wick steadies.',
    ].join('\n\n'),
    signature: 'Archivist IV · Duty Note at the Gate Desk',
    preferredPlacement: 'surface',
    meta: {
      isAnchor: true,
      anchorId: 'intro_controls_archivist',
      voice: 'Archivist IV',
      thread: 'archive',
      mood: 'hint',
      intensity: 0,
      paper: 'parchment',
      length: 'note',
      secondReadMargin: 'Keep F near the sconces until your first ward catches.',
    },
  };
}

/**
 * Reward letter addressed directly to the player after returning Elara's spectacles
 * inside the scripted first 15 minutes.
 */
export function createAddressedToYouLetter(cx: number, cz: number): Letter {
  const layout = getChunkLayout(cx, cz);
  const desk = layout.desks[0];
  const worldX = layout.worldX + (desk ? desk.localX + 0.15 : 0.8);
  const worldZ = layout.worldZ + (desk ? desk.localZ - 0.15 : 0.4);

  return {
    id: 'secret_addressed_to_you',
    chunk_x: cx,
    chunk_y: 0,
    chunk_z: cz,
    pos_x: worldX,
    pos_y: 1.48,
    pos_z: worldZ,
    rot_x: 0,
    rot_y: 0.35,
    rot_z: 0,
    placement_type: 'floating',
    body: [
      'To whoever set the brass spectacles back beside the index inkwell—thank you.',
      'No one returns lost glass on the ground floor anymore. A pale mark should now hold inside your candle flame: call it Elara’s Ward. While it burns, one cold touch in the dark will break against the wax instead of you.',
      'When your hand feels steady, walk east to Room (1, 0). The stair fork there divides the upper Act I reading rooms from the damp Act II stacks below. M. went that way with two pages missing from her satchel.',
    ].join('\n\n'),
    signature: 'Elara · Written to the New Keeper',
    created_at: new Date().toISOString(),
    expires_at: null,
    meta: {
      isAnchor: true,
      anchorId: 'secret_addressed_to_you',
      voice: 'Elara',
      thread: 'love',
      mood: 'warm',
      intensity: 0,
      paper: 'parchment',
      length: 'note',
      secondReadMargin: 'Eastward at (1, 0), brass goes up and iron goes down.',
    },
  };
}

export function getFirstForkWorldBounds(): {
  minX: number;
  maxX: number;
  upZ: number;
  downZ: number;
} {
  return {
    minX: CHUNK_SIZE + 5.6,
    maxX: CHUNK_SIZE + 7.6,
    upZ: -5.4,
    downZ: 5.4,
  };
}

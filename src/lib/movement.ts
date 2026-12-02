import type { FootstepGait } from '../audio/footsteps.ts';
import { PLAYER_CROUCH_HEIGHT, PLAYER_STAND_HEIGHT } from './world.ts';

export const EYE_HEIGHT = 1.68;
export const CROUCH_EYE_HEIGHT = 1.0;
export const WALK_SPEED = 4.6;
export const CROUCH_SPEED = WALK_SPEED * 0.5;
export const SPRINT_SPEED = 7.4;
export const GRAVITY = 19.0;
export const JUMP_VELOCITY = 6.2;
export const STAND_HEAD_BOB = 0.032;
export const CROUCH_HEAD_BOB = 0.016;

export interface MovementModeInput {
  wantCrouch: boolean;
  wantSprint: boolean;
  ceilingY: number;
  footY: number;
}

export interface MovementMode {
  crouching: boolean;
  sprinting: boolean;
  canStand: boolean;
  canJump: boolean;
  maxSpeed: number;
  eyeHeight: number;
  playerHeight: number;
  bobAmplitude: number;
  gait: FootstepGait;
}

/**
 * Computes crouch, sprint, speed, eye height, collider height, and footstep gait
 * from input and overhead clearance without allocating when `out` is provided.
 */
export function resolveMovementMode(
  input: MovementModeInput,
  out: MovementMode = {
    crouching: false,
    sprinting: false,
    canStand: true,
    canJump: true,
    maxSpeed: WALK_SPEED,
    eyeHeight: EYE_HEIGHT,
    playerHeight: PLAYER_STAND_HEIGHT,
    bobAmplitude: STAND_HEAD_BOB,
    gait: 'walk',
  }
): MovementMode {
  const canStand = input.ceilingY - input.footY >= PLAYER_STAND_HEIGHT;
  const crouching = input.wantCrouch || !canStand;
  const sprinting = !crouching && input.wantSprint;
  const playerHeight = crouching ? PLAYER_CROUCH_HEIGHT : PLAYER_STAND_HEIGHT;

  out.crouching = crouching;
  out.sprinting = sprinting;
  out.canStand = canStand;
  out.canJump = input.ceilingY - input.footY > playerHeight + 0.15;
  out.maxSpeed = crouching ? CROUCH_SPEED : sprinting ? SPRINT_SPEED : WALK_SPEED;
  out.eyeHeight = crouching ? CROUCH_EYE_HEIGHT : EYE_HEIGHT;
  out.playerHeight = playerHeight;
  out.bobAmplitude = crouching ? CROUCH_HEAD_BOB : STAND_HEAD_BOB;
  out.gait = crouching ? 'crouch' : sprinting ? 'sprint' : 'walk';
  return out;
}

/**
 * Returns the highest valid `footY` under an overhead collider ceiling so jumping
 * cannot clip the player's head through low gaps.
 */
export function getMaxFootY(playerHeight: number, ceilingY: number): number {
  return Math.max(0, ceilingY - playerHeight);
}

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

export const MAX_STAMINA = 1.0;
export const STAMINA_DRAIN_PER_SEC = 0.16;
export const STAMINA_RECOVER_IDLE_PER_SEC = 0.24;
export const STAMINA_RECOVER_MOVE_PER_SEC = 0.13;
export const STAMINA_RECOVER_SEATED_PER_SEC = 0.3;
export const STAMINA_RECOVERY_THRESHOLD = 0.35;
export const STAMINA_TIRED_THRESHOLD = 0.45;

export const NOISE_WALK = 0.3;
export const NOISE_CROUCH = NOISE_WALK * 0.1;
export const NOISE_SPRINT = 0.85;
export const NOISE_TIRED_BREATH = 0.18;
export const NOISE_SOFT_LANDING = 0.45;
export const NOISE_HARD_LANDING = 1.0;
export const NOISE_DECAY_PER_SEC = 1.25;
export const SOFT_LANDING_SPEED = 1.8;
export const HARD_LANDING_SPEED = 5.5;

export type LandingKind = 'none' | 'soft' | 'hard';

export interface MovementModeInput {
  wantCrouch: boolean;
  wantSprint: boolean;
  ceilingY: number;
  footY: number;
  canSprint?: boolean;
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

export interface StaminaState {
  stamina: number;
  exhausted: boolean;
  tired: boolean;
}

export interface NoiseState {
  current: number;
  spike: number;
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
  const sprinting = !crouching && input.canSprint !== false && input.wantSprint;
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

export function createStaminaState(): StaminaState {
  return {
    stamina: MAX_STAMINA,
    exhausted: false,
    tired: false,
  };
}

/**
 * Advances stamina drain/recovery in place (zero per-frame allocations).
 * Exhaustion locks out sprinting until stamina reaches `STAMINA_RECOVERY_THRESHOLD`.
 */
export function stepStamina(
  state: StaminaState,
  dtRaw: number,
  sprinting: boolean,
  moving: boolean,
  seated: boolean
): StaminaState {
  const dt = Math.max(0, dtRaw);
  if (sprinting && moving) {
    state.stamina = Math.max(0, state.stamina - STAMINA_DRAIN_PER_SEC * dt);
    if (state.stamina <= 0) {
      state.exhausted = true;
    }
  } else {
    const recoverRate = seated
      ? STAMINA_RECOVER_SEATED_PER_SEC
      : moving
        ? STAMINA_RECOVER_MOVE_PER_SEC
        : STAMINA_RECOVER_IDLE_PER_SEC;
    state.stamina = Math.min(MAX_STAMINA, state.stamina + recoverRate * dt);
    if (state.exhausted && state.stamina >= STAMINA_RECOVERY_THRESHOLD) {
      state.exhausted = false;
    }
  }

  state.tired = state.exhausted || state.stamina < STAMINA_TIRED_THRESHOLD;
  return state;
}

/** Returns normalized tiredness `[0..1]` for breath intensity and cadence scaling. */
export function getTiredness(state: StaminaState): number {
  if (!state.tired) return 0;
  const raw = state.exhausted
    ? Math.max(0.55, (STAMINA_TIRED_THRESHOLD - state.stamina) / STAMINA_TIRED_THRESHOLD)
    : (STAMINA_TIRED_THRESHOLD - state.stamina) / STAMINA_TIRED_THRESHOLD;
  return Math.max(0, Math.min(1, raw));
}

/** Returns seconds between paced heavy breaths as a function of tiredness `[0..1]`. */
export function getBreathIntervalSec(tiredness: number): number {
  const t = Math.max(0, Math.min(1, tiredness));
  return 1.25 - t * 0.53;
}

/** Classifies a downward landing impact speed (m/s) as none, soft, or hard. */
export function classifyLanding(impactSpeed: number): LandingKind {
  if (impactSpeed >= HARD_LANDING_SPEED) return 'hard';
  if (impactSpeed >= SOFT_LANDING_SPEED) return 'soft';
  return 'none';
}

export function createNoiseState(): NoiseState {
  return { current: 0, spike: 0 };
}

/** Quantizes noise to `[0..1]` at 2 decimal places to prevent store update churn. */
export function quantizeNoise(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const clamped = Math.max(0, Math.min(1, value));
  return Math.round(clamped * 100) / 100;
}

/** Injects an instantaneous landing noise spike into `state` without allocating. */
export function triggerLandingNoise(
  state: NoiseState,
  kind: Exclude<LandingKind, 'none'>,
  crouching: boolean
): void {
  const spike =
    kind === 'hard' ? NOISE_HARD_LANDING : crouching ? NOISE_CROUCH * 2 : NOISE_SOFT_LANDING;
  if (spike > state.spike) state.spike = spike;
  if (spike > state.current) state.current = spike;
}

/**
 * Updates player noise `[0..1]` in place and returns the quantized noise value.
 * Movement noise rises immediately; spikes and release decay smoothly.
 */
export function stepNoise(
  state: NoiseState,
  dtRaw: number,
  gait: FootstepGait,
  moving: boolean,
  tired: boolean
): number {
  const dt = Math.max(0, dtRaw);
  state.spike = Math.max(0, state.spike - NOISE_DECAY_PER_SEC * dt);

  let movementNoise = 0;
  if (moving) {
    if (gait === 'sprint') movementNoise = NOISE_SPRINT;
    else if (gait === 'crouch') movementNoise = NOISE_CROUCH;
    else if (gait === 'walk') movementNoise = NOISE_WALK;
  }

  const breathNoise = tired ? NOISE_TIRED_BREATH : 0;
  const target = Math.max(movementNoise, breathNoise, state.spike);

  if (target >= state.current) {
    state.current = target;
  } else {
    state.current = Math.max(target, state.current - NOISE_DECAY_PER_SEC * dt);
  }

  return quantizeNoise(state.current);
}

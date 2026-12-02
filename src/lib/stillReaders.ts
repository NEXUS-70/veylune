import type { ScareProfile } from './floorProfile';
import type { ActiveWard } from './wards';

export const STILL_READER_VARIANTS = ['standing', 'seated', 'hanging'] as const;
export type StillReaderVariant = (typeof STILL_READER_VARIANTS)[number];

export const STILL_READER_MIN_STOP_MOTION_FPS = 8;
export const STILL_READER_MAX_STOP_MOTION_FPS = 12;
export const STILL_READER_STOP_MOTION_FPS = 10;
export const STILL_READER_POSE_COUNT = 6;
export const STILL_READER_APPROACH_SPEED_MPS = 1.85;
export const STILL_READER_MIN_DIST_M = 1.9;
export const STILL_READER_MAX_LIFETIME_SEC = 22;
export const STILL_READER_MAX_SEEN_FREEZE_SEC = 8;
export const STILL_READER_LOOK_DOT_THRESHOLD = 0.58;
export const STILL_READER_SEATED_HEAD_SNAP_RAD = 0.48;
export const STILL_READER_HANGING_MIN_DROP_M = 5.0;
export const STILL_READER_HANGING_MAX_DROP_M = 5.9;

export type StillReaderDismissReason = 'expired' | 'stared_out' | 'blocked';

export interface ActiveStillReader {
  id: string;
  variant: StillReaderVariant;
  floor: number;
  x: number;
  y: number;
  z: number;
  spawnedAt: number;
  ageSec: number;
  poseIndex: number;
  poseAccumSec: number;
  stopMotionFps: number;
  frozen: boolean;
  seenSec: number;
  seenCount: number;
  stepsTaken: number;
  distanceM: number;
  seed: number;
  groupSize: number;
  bodyYaw: number;
  headYaw: number;
  ceilingY: number;
  hangDropM: number;
  archivistCalmed: boolean;
  calmProgress: number;
}

export interface StillReaderApproachInput {
  playerX: number;
  playerZ: number;
  dt: number;
  isSeen: boolean;
  speedMps?: number;
  minStopDistM?: number;
  archivistWardActive?: boolean;
  canMoveTo?: (nx: number, nz: number) => boolean;
}

export interface StillReaderArchivistCalm {
  calmed: boolean;
  swayScale: number;
  opacityScale: number;
  haloScale: number;
}

export interface StillReaderPoseFrame {
  torsoPitch: number;
  torsoRoll: number;
  torsoYaw: number;
  headPitch: number;
  headRoll: number;
  headYaw: number;
  leftShoulderPitch: number;
  leftShoulderRoll: number;
  leftElbowPitch: number;
  rightShoulderPitch: number;
  rightShoulderRoll: number;
  rightElbowPitch: number;
  leftHipPitch: number;
  leftKneePitch: number;
  rightHipPitch: number;
  rightKneePitch: number;
  bobY: number;
}

const STANDING_POSES: readonly StillReaderPoseFrame[] = [
  {
    torsoPitch: 0.14,
    torsoRoll: -0.06,
    torsoYaw: 0.05,
    headPitch: 0.22,
    headRoll: -0.34,
    headYaw: 0.12,
    leftShoulderPitch: -0.32,
    leftShoulderRoll: 0.16,
    leftElbowPitch: -0.68,
    rightShoulderPitch: 0.24,
    rightShoulderRoll: -0.22,
    rightElbowPitch: -0.42,
    leftHipPitch: -0.26,
    leftKneePitch: 0.34,
    rightHipPitch: 0.22,
    rightKneePitch: 0.12,
    bobY: 0.0,
  },
  {
    torsoPitch: 0.2,
    torsoRoll: 0.08,
    torsoYaw: -0.07,
    headPitch: -0.14,
    headRoll: 0.28,
    headYaw: -0.18,
    leftShoulderPitch: 0.18,
    leftShoulderRoll: 0.24,
    leftElbowPitch: -0.92,
    rightShoulderPitch: -0.44,
    rightShoulderRoll: -0.14,
    rightElbowPitch: -0.58,
    leftHipPitch: 0.16,
    leftKneePitch: 0.18,
    rightHipPitch: -0.28,
    rightKneePitch: 0.42,
    bobY: 0.04,
  },
  {
    torsoPitch: 0.11,
    torsoRoll: -0.1,
    torsoYaw: 0.09,
    headPitch: 0.3,
    headRoll: -0.44,
    headYaw: -0.08,
    leftShoulderPitch: -0.52,
    leftShoulderRoll: 0.12,
    leftElbowPitch: -0.36,
    rightShoulderPitch: 0.12,
    rightShoulderRoll: -0.28,
    rightElbowPitch: -0.84,
    leftHipPitch: -0.34,
    leftKneePitch: 0.46,
    rightHipPitch: 0.28,
    rightKneePitch: 0.16,
    bobY: -0.03,
  },
  {
    torsoPitch: 0.24,
    torsoRoll: 0.04,
    torsoYaw: -0.03,
    headPitch: 0.06,
    headRoll: 0.4,
    headYaw: 0.22,
    leftShoulderPitch: 0.26,
    leftShoulderRoll: 0.2,
    leftElbowPitch: -0.78,
    rightShoulderPitch: -0.28,
    rightShoulderRoll: -0.18,
    rightElbowPitch: -0.48,
    leftHipPitch: 0.24,
    leftKneePitch: 0.14,
    rightHipPitch: -0.36,
    rightKneePitch: 0.48,
    bobY: 0.05,
  },
  {
    torsoPitch: 0.16,
    torsoRoll: -0.12,
    torsoYaw: 0.08,
    headPitch: -0.2,
    headRoll: -0.26,
    headYaw: 0.16,
    leftShoulderPitch: -0.22,
    leftShoulderRoll: 0.28,
    leftElbowPitch: -1.04,
    rightShoulderPitch: 0.32,
    rightShoulderRoll: -0.12,
    rightElbowPitch: -0.66,
    leftHipPitch: -0.18,
    leftKneePitch: 0.3,
    rightHipPitch: 0.14,
    rightKneePitch: 0.26,
    bobY: 0.01,
  },
  {
    torsoPitch: 0.22,
    torsoRoll: 0.11,
    torsoYaw: -0.1,
    headPitch: 0.26,
    headRoll: 0.32,
    headYaw: -0.24,
    leftShoulderPitch: 0.08,
    leftShoulderRoll: 0.18,
    leftElbowPitch: -0.5,
    rightShoulderPitch: -0.48,
    rightShoulderRoll: -0.24,
    rightElbowPitch: -0.94,
    leftHipPitch: 0.3,
    leftKneePitch: 0.2,
    rightHipPitch: -0.22,
    rightKneePitch: 0.38,
    bobY: -0.02,
  },
];

const SEATED_POSES: readonly StillReaderPoseFrame[] = [
  {
    torsoPitch: 0.36,
    torsoRoll: -0.07,
    torsoYaw: 0.04,
    headPitch: 0.16,
    headRoll: -0.44,
    headYaw: 0.05,
    leftShoulderPitch: -0.52,
    leftShoulderRoll: 0.16,
    leftElbowPitch: -0.95,
    rightShoulderPitch: -0.46,
    rightShoulderRoll: -0.18,
    rightElbowPitch: -1.02,
    leftHipPitch: -1.36,
    leftKneePitch: 1.44,
    rightHipPitch: -1.28,
    rightKneePitch: 1.38,
    bobY: 0.0,
  },
  {
    torsoPitch: 0.42,
    torsoRoll: 0.08,
    torsoYaw: -0.05,
    headPitch: -0.08,
    headRoll: 0.48,
    headYaw: -0.06,
    leftShoulderPitch: -0.44,
    leftShoulderRoll: 0.22,
    leftElbowPitch: -1.08,
    rightShoulderPitch: -0.58,
    rightShoulderRoll: -0.14,
    rightElbowPitch: -0.88,
    leftHipPitch: -1.34,
    leftKneePitch: 1.42,
    rightHipPitch: -1.32,
    rightKneePitch: 1.4,
    bobY: -0.015,
  },
  {
    torsoPitch: 0.32,
    torsoRoll: -0.11,
    torsoYaw: 0.07,
    headPitch: 0.24,
    headRoll: -0.54,
    headYaw: 0.09,
    leftShoulderPitch: -0.62,
    leftShoulderRoll: 0.14,
    leftElbowPitch: -0.84,
    rightShoulderPitch: -0.42,
    rightShoulderRoll: -0.24,
    rightElbowPitch: -1.14,
    leftHipPitch: -1.38,
    leftKneePitch: 1.48,
    rightHipPitch: -1.24,
    rightKneePitch: 1.34,
    bobY: 0.01,
  },
  {
    torsoPitch: 0.46,
    torsoRoll: 0.05,
    torsoYaw: -0.03,
    headPitch: 0.04,
    headRoll: 0.38,
    headYaw: -0.04,
    leftShoulderPitch: -0.48,
    leftShoulderRoll: 0.2,
    leftElbowPitch: -1.12,
    rightShoulderPitch: -0.54,
    rightShoulderRoll: -0.16,
    rightElbowPitch: -0.92,
    leftHipPitch: -1.32,
    leftKneePitch: 1.4,
    rightHipPitch: -1.36,
    rightKneePitch: 1.46,
    bobY: -0.01,
  },
  {
    torsoPitch: 0.38,
    torsoRoll: -0.09,
    torsoYaw: 0.06,
    headPitch: -0.14,
    headRoll: -0.36,
    headYaw: 0.08,
    leftShoulderPitch: -0.56,
    leftShoulderRoll: 0.24,
    leftElbowPitch: -0.98,
    rightShoulderPitch: -0.48,
    rightShoulderRoll: -0.22,
    rightElbowPitch: -1.06,
    leftHipPitch: -1.36,
    leftKneePitch: 1.46,
    rightHipPitch: -1.3,
    rightKneePitch: 1.38,
    bobY: 0.015,
  },
  {
    torsoPitch: 0.4,
    torsoRoll: 0.1,
    torsoYaw: -0.08,
    headPitch: 0.2,
    headRoll: 0.52,
    headYaw: -0.09,
    leftShoulderPitch: -0.42,
    leftShoulderRoll: 0.15,
    leftElbowPitch: -1.04,
    rightShoulderPitch: -0.6,
    rightShoulderRoll: -0.2,
    rightElbowPitch: -0.86,
    leftHipPitch: -1.34,
    leftKneePitch: 1.42,
    rightHipPitch: -1.28,
    rightKneePitch: 1.36,
    bobY: -0.005,
  },
];

const HANGING_POSES: readonly StillReaderPoseFrame[] = [
  {
    torsoPitch: 0.18,
    torsoRoll: -0.08,
    torsoYaw: 0.06,
    headPitch: 0.46,
    headRoll: -0.42,
    headYaw: 0.12,
    leftShoulderPitch: 0.18,
    leftShoulderRoll: 0.14,
    leftElbowPitch: -0.24,
    rightShoulderPitch: 0.08,
    rightShoulderRoll: -0.18,
    rightElbowPitch: -0.36,
    leftHipPitch: 0.12,
    leftKneePitch: 0.18,
    rightHipPitch: -0.06,
    rightKneePitch: 0.22,
    bobY: 0.0,
  },
  {
    torsoPitch: 0.22,
    torsoRoll: 0.06,
    torsoYaw: -0.09,
    headPitch: 0.52,
    headRoll: 0.36,
    headYaw: -0.14,
    leftShoulderPitch: 0.08,
    leftShoulderRoll: 0.2,
    leftElbowPitch: -0.34,
    rightShoulderPitch: 0.22,
    rightShoulderRoll: -0.12,
    rightElbowPitch: -0.2,
    leftHipPitch: -0.04,
    leftKneePitch: 0.24,
    rightHipPitch: 0.14,
    rightKneePitch: 0.14,
    bobY: 0.02,
  },
  {
    torsoPitch: 0.15,
    torsoRoll: 0.11,
    torsoYaw: 0.1,
    headPitch: 0.38,
    headRoll: 0.48,
    headYaw: 0.18,
    leftShoulderPitch: 0.24,
    leftShoulderRoll: 0.1,
    leftElbowPitch: -0.18,
    rightShoulderPitch: -0.08,
    rightShoulderRoll: -0.22,
    rightElbowPitch: -0.44,
    leftHipPitch: 0.16,
    leftKneePitch: 0.12,
    rightHipPitch: -0.1,
    rightKneePitch: 0.28,
    bobY: -0.015,
  },
  {
    torsoPitch: 0.24,
    torsoRoll: -0.05,
    torsoYaw: -0.06,
    headPitch: 0.56,
    headRoll: -0.34,
    headYaw: -0.1,
    leftShoulderPitch: 0.12,
    leftShoulderRoll: 0.18,
    leftElbowPitch: -0.3,
    rightShoulderPitch: 0.18,
    rightShoulderRoll: -0.14,
    rightElbowPitch: -0.26,
    leftHipPitch: -0.08,
    leftKneePitch: 0.26,
    rightHipPitch: 0.1,
    rightKneePitch: 0.18,
    bobY: 0.025,
  },
  {
    torsoPitch: 0.17,
    torsoRoll: -0.11,
    torsoYaw: 0.08,
    headPitch: 0.42,
    headRoll: -0.5,
    headYaw: 0.15,
    leftShoulderPitch: -0.04,
    leftShoulderRoll: 0.24,
    leftElbowPitch: -0.42,
    rightShoulderPitch: 0.24,
    rightShoulderRoll: -0.1,
    rightElbowPitch: -0.18,
    leftHipPitch: 0.14,
    leftKneePitch: 0.16,
    rightHipPitch: -0.04,
    rightKneePitch: 0.24,
    bobY: -0.02,
  },
  {
    torsoPitch: 0.2,
    torsoRoll: 0.09,
    torsoYaw: -0.12,
    headPitch: 0.48,
    headRoll: 0.4,
    headYaw: -0.16,
    leftShoulderPitch: 0.2,
    leftShoulderRoll: 0.12,
    leftElbowPitch: -0.22,
    rightShoulderPitch: 0.04,
    rightShoulderRoll: -0.2,
    rightElbowPitch: -0.38,
    leftHipPitch: 0.06,
    leftKneePitch: 0.2,
    rightHipPitch: 0.08,
    rightKneePitch: 0.16,
    bobY: 0.01,
  },
];

/**
 * Returns the discrete pose-to-pose stop-motion frame for a Standing Still Reader.
 */
export function getStillReaderStandingPose(poseIndex: number): StillReaderPoseFrame {
  const len = STANDING_POSES.length;
  const idx = ((Math.trunc(poseIndex) % len) + len) % len;
  return STANDING_POSES[idx];
}

/**
 * Returns the discrete stop-motion frame for a Seated Still Reader.
 */
export function getStillReaderSeatedPose(poseIndex: number): StillReaderPoseFrame {
  const len = SEATED_POSES.length;
  const idx = ((Math.trunc(poseIndex) % len) + len) % len;
  return SEATED_POSES[idx];
}

/**
 * Returns the discrete stop-motion frame for a Hanging Still Reader.
 */
export function getStillReaderHangingPose(poseIndex: number): StillReaderPoseFrame {
  const len = HANGING_POSES.length;
  const idx = ((Math.trunc(poseIndex) % len) + len) % len;
  return HANGING_POSES[idx];
}

/**
 * Returns the discrete pose-to-pose frame for any Still Reader variant.
 */
export function getStillReaderPose(
  variant: StillReaderVariant,
  poseIndex: number
): StillReaderPoseFrame {
  if (variant === 'seated') return getStillReaderSeatedPose(poseIndex);
  if (variant === 'hanging') return getStillReaderHangingPose(poseIndex);
  return getStillReaderStandingPose(poseIndex);
}

/**
 * Wraps any angle in radians into [-PI, PI].
 */
export function wrapAngleRad(angle: number): number {
  if (!Number.isFinite(angle)) return 0;
  let a = (angle + Math.PI) % (Math.PI * 2);
  if (a < 0) a += Math.PI * 2;
  return a - Math.PI;
}

/**
 * Picks a Still Reader variant deterministically from the floor's ScareProfile and a roll in [0, 1).
 */
export function pickStillReaderVariant(
  scareProfile: Pick<ScareProfile, 'allowStillReaders' | 'allowHangers'>,
  roll: number
): StillReaderVariant {
  const r = Number.isFinite(roll) ? ((roll % 1) + 1) % 1 : 0;
  if (scareProfile.allowStillReaders && scareProfile.allowHangers) {
    if (r < 0.34) return 'standing';
    if (r < 0.68) return 'seated';
    return 'hanging';
  }
  if (scareProfile.allowStillReaders) {
    return r < 0.52 ? 'standing' : 'seated';
  }
  if (scareProfile.allowHangers) {
    return 'hanging';
  }
  return 'standing';
}

/**
 * Returns true if an active, warmed, charged Archivist's Ward is present.
 */
export function hasActiveArchivistWard(wards: readonly ActiveWard[]): boolean {
  for (let i = 0; i < wards.length; i++) {
    const w = wards[i];
    if (w.id === 'ward_archivist' && !w.dormant && w.warmthSec > 0 && w.charges > 0) {
      return true;
    }
  }
  return false;
}

/**
 * Resolves how Archivist's Ward calms and gently fades Hanging Still Readers.
 */
export function resolveStillReaderArchivistCalm(
  readerOrVariant: Pick<ActiveStillReader, 'variant' | 'calmProgress'> | StillReaderVariant,
  wards: readonly ActiveWard[]
): StillReaderArchivistCalm {
  const variant = typeof readerOrVariant === 'string' ? readerOrVariant : readerOrVariant.variant;
  const wardActive = hasActiveArchivistWard(wards);
  if (variant !== 'hanging' || !wardActive) {
    return { calmed: false, swayScale: 1, opacityScale: 1, haloScale: 1 };
  }
  const progress =
    typeof readerOrVariant === 'string'
      ? 1
      : Math.max(0.35, Math.min(1, readerOrVariant.calmProgress || 0.35));
  return {
    calmed: true,
    swayScale: Math.max(0.08, 1 - 0.9 * progress),
    opacityScale: Math.max(0.24, 1 - 0.72 * progress),
    haloScale: Math.max(0.12, 1 - 0.85 * progress),
  };
}

/**
 * Clamps stop-motion frame rate to the 8-12 fps creature silhouette spec.
 */
export function clampStopMotionFps(fps: number): number {
  if (!Number.isFinite(fps)) return STILL_READER_STOP_MOTION_FPS;
  return Math.max(
    STILL_READER_MIN_STOP_MOTION_FPS,
    Math.min(STILL_READER_MAX_STOP_MOTION_FPS, fps)
  );
}

/**
 * Evaluates the look-away rule in XZ: true when the target lies within the player's
 * horizontal view cone (`cosThreshold`) and has unobstructed line of sight.
 */
export function isPlayerLookingAtTarget(
  playerX: number,
  playerZ: number,
  forwardX: number,
  forwardZ: number,
  targetX: number,
  targetZ: number,
  cosThreshold: number = STILL_READER_LOOK_DOT_THRESHOLD,
  hasLineOfSight = true
): boolean {
  if (!hasLineOfSight) return false;
  const fLenSq = forwardX * forwardX + forwardZ * forwardZ;
  if (fLenSq < 1e-8) return false;

  const dx = targetX - playerX;
  const dz = targetZ - playerZ;
  const distSq = dx * dx + dz * dz;
  if (distSq < 1e-6) return true;

  const invF = 1 / Math.sqrt(fLenSq);
  const invD = 1 / Math.sqrt(distSq);
  const dot = (forwardX * invF) * (dx * invD) + (forwardZ * invF) * (dz * invD);
  return dot >= cosThreshold;
}

/**
 * Advances a Still Reader strictly while unseen (`isSeen === false`).
 * - Standing: approaches player and steps pose at 8-12 fps while unseen; freezes when seen.
 * - Seated: stays in place and snaps crooked head rotation toward player at 8-12 fps ONLY while unseen; freezes when seen.
 * - Hanging: sways in ceiling chains at 8-12 fps while unseen, freezes when seen, and calms/fades gently when `ward_archivist` is active.
 */
export function stepStillReaderApproach(
  reader: ActiveStillReader,
  input: StillReaderApproachInput
): ActiveStillReader {
  const dt = input.dt;
  if (!Number.isFinite(dt) || dt <= 0) return reader;

  const dx = input.playerX - reader.x;
  const dz = input.playerZ - reader.z;
  const dist = Math.hypot(dx, dz);

  const isHanging = reader.variant === 'hanging';
  const wardCalmed = isHanging && Boolean(input.archivistWardActive);
  const prevCalm = reader.calmProgress ?? 0;
  const nextCalm = isHanging
    ? wardCalmed
      ? Math.min(1, prevCalm + dt * 0.45)
      : Math.max(0, prevCalm - dt * 0.6)
    : 0;

  if (input.isSeen) {
    return {
      ...reader,
      ageSec: reader.ageSec + dt,
      frozen: true,
      seenSec: reader.seenSec + dt,
      seenCount: reader.frozen ? reader.seenCount : reader.seenCount + 1,
      distanceM: dist,
      archivistCalmed: wardCalmed,
      calmProgress: nextCalm,
    };
  }

  const fps = clampStopMotionFps(reader.stopMotionFps);
  const frameStepSec = 1 / fps;
  let nextAccum = reader.poseAccumSec + dt;
  let nextPose = reader.poseIndex;
  let nextSteps = reader.stepsTaken;
  let frameTicks = 0;

  while (nextAccum + 1e-6 >= frameStepSec) {
    nextAccum -= frameStepSec;
    nextPose = (nextPose + 1) % STILL_READER_POSE_COUNT;
    nextSteps += 1;
    frameTicks += 1;
  }

  let nextHeadYaw = reader.headYaw ?? 0;
  if (reader.variant === 'seated' && frameTicks > 0) {
    const toPlayerYaw = Math.atan2(dx, dz);
    const bodyYaw = reader.bodyYaw ?? 0;
    const targetRelYaw = wrapAngleRad(toPlayerYaw - bodyYaw);
    for (let t = 0; t < frameTicks; t++) {
      const diff = wrapAngleRad(targetRelYaw - nextHeadYaw);
      if (Math.abs(diff) <= STILL_READER_SEATED_HEAD_SNAP_RAD) {
        nextHeadYaw = targetRelYaw;
        break;
      }
      nextHeadYaw = wrapAngleRad(
        nextHeadYaw + Math.sign(diff) * STILL_READER_SEATED_HEAD_SNAP_RAD
      );
    }
  }

  let nextX = reader.x;
  let nextZ = reader.z;
  let nextDist = dist;

  if (reader.variant === 'standing') {
    const speed = Math.max(0, input.speedMps ?? STILL_READER_APPROACH_SPEED_MPS);
    const minStop = Math.max(0.4, input.minStopDistM ?? STILL_READER_MIN_DIST_M);

    if (dist > minStop + 1e-4 && dist > 1e-6 && speed > 0) {
      const stepDist = Math.min(dist - minStop, speed * dt);
      const dirX = dx / dist;
      const dirZ = dz / dist;
      const candX = reader.x + dirX * stepDist;
      const candZ = reader.z + dirZ * stepDist;
      const canMove = input.canMoveTo;

      if (!canMove || canMove(candX, candZ)) {
        nextX = candX;
        nextZ = candZ;
      } else {
        const perpX = -dirZ;
        const perpZ = dirX;
        const sideSign = nextPose % 2 === 0 ? 1 : -1;
        const alt1X = reader.x + (dirX * 0.72 + perpX * 0.69 * sideSign) * stepDist;
        const alt1Z = reader.z + (dirZ * 0.72 + perpZ * 0.69 * sideSign) * stepDist;
        const alt2X = reader.x + (dirX * 0.72 - perpX * 0.69 * sideSign) * stepDist;
        const alt2Z = reader.z + (dirZ * 0.72 - perpZ * 0.69 * sideSign) * stepDist;
        if (canMove(alt1X, alt1Z)) {
          nextX = alt1X;
          nextZ = alt1Z;
        } else if (canMove(alt2X, alt2Z)) {
          nextX = alt2X;
          nextZ = alt2Z;
        }
      }

      nextDist = Math.hypot(input.playerX - nextX, input.playerZ - nextZ);
    }
  }

  return {
    ...reader,
    x: nextX,
    z: nextZ,
    ageSec: reader.ageSec + dt,
    poseIndex: nextPose,
    poseAccumSec: Math.max(0, nextAccum),
    stopMotionFps: fps,
    frozen: false,
    seenSec: 0,
    stepsTaken: nextSteps,
    distanceM: nextDist,
    headYaw: nextHeadYaw,
    archivistCalmed: wardCalmed,
    calmProgress: nextCalm,
  };
}

/**
 * Returns a dismissal reason once a Still Reader encounter has timed out or been stared out.
 */
export function shouldDismissStillReader(
  reader: ActiveStillReader
): StillReaderDismissReason | null {
  if (reader.ageSec >= STILL_READER_MAX_LIFETIME_SEC) return 'expired';
  if (reader.frozen && reader.seenSec >= STILL_READER_MAX_SEEN_FREEZE_SEC) return 'stared_out';
  return null;
}

export interface StandingClusterMember {
  localRight: number;
  localBack: number;
  heightScale: number;
  poseOffset: number;
}

const CLUSTER_PRESETS: readonly StandingClusterMember[] = [
  { localRight: 0, localBack: 0, heightScale: 1.0, poseOffset: 0 },
  { localRight: -0.78, localBack: 0.42, heightScale: 0.94, poseOffset: 2 },
  { localRight: 0.74, localBack: 0.58, heightScale: 1.08, poseOffset: 4 },
];

/**
 * Deterministic local cluster offsets for Standing Still Readers (1-3 silhouettes).
 */
export function getStandingClusterOffsets(
  groupSize: number,
  seed: number
): StandingClusterMember[] {
  const clamped = Math.max(1, Math.min(3, Math.trunc(groupSize)));
  const flip = (seed & 1) === 1 ? -1 : 1;
  const out: StandingClusterMember[] = [];
  for (let i = 0; i < clamped; i++) {
    const base = CLUSTER_PRESETS[i];
    out.push({
      localRight: base.localRight * flip,
      localBack: base.localBack,
      heightScale: base.heightScale,
      poseOffset: (base.poseOffset + (seed % STILL_READER_POSE_COUNT)) % STILL_READER_POSE_COUNT,
    });
  }
  return out;
}

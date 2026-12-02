export const STILL_READER_VARIANTS = ['standing'] as const;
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
}

export interface StillReaderApproachInput {
  playerX: number;
  playerZ: number;
  dt: number;
  isSeen: boolean;
  speedMps?: number;
  minStopDistM?: number;
  canMoveTo?: (nx: number, nz: number) => boolean;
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

/**
 * Returns the discrete pose-to-pose stop-motion frame for a Standing Still Reader.
 */
export function getStillReaderStandingPose(poseIndex: number): StillReaderPoseFrame {
  const len = STANDING_POSES.length;
  const idx = ((Math.trunc(poseIndex) % len) + len) % len;
  return STANDING_POSES[idx];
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
 * When seen (`isSeen === true`), both world position and stop-motion pose freeze immediately.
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

  if (input.isSeen) {
    return {
      ...reader,
      ageSec: reader.ageSec + dt,
      frozen: true,
      seenSec: reader.seenSec + dt,
      seenCount: reader.frozen ? reader.seenCount : reader.seenCount + 1,
      distanceM: dist,
    };
  }

  const fps = clampStopMotionFps(reader.stopMotionFps);
  const frameStepSec = 1 / fps;
  let nextAccum = reader.poseAccumSec + dt;
  let nextPose = reader.poseIndex;
  let nextSteps = reader.stepsTaken;

  while (nextAccum + 1e-6 >= frameStepSec) {
    nextAccum -= frameStepSec;
    nextPose = (nextPose + 1) % STILL_READER_POSE_COUNT;
    nextSteps += 1;
  }

  const speed = Math.max(0, input.speedMps ?? STILL_READER_APPROACH_SPEED_MPS);
  const minStop = Math.max(0.4, input.minStopDistM ?? STILL_READER_MIN_DIST_M);
  let nextX = reader.x;
  let nextZ = reader.z;
  let nextDist = dist;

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

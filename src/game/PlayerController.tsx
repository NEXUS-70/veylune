import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import {
  WALL_HEIGHT,
  findSafeSpawnNear,
  getBookPassage,
  getCeilingClearanceAt,
  getChunkCoords,
  getSurfaceAt,
  isWorldBlocked,
} from '../lib/world';
import { sampleWalkableGround } from '../lib/stairs';
import { getFloorProfile } from '../lib/floorProfile';
import {
  EYE_HEIGHT,
  GRAVITY,
  JUMP_VELOCITY,
  MAX_STAMINA,
  classifyLanding,
  createNoiseState,
  createStaminaState,
  getBreathIntervalSec,
  getMaxFootY,
  getTiredness,
  resolveMovementMode,
  stepNoise,
  stepStamina,
  triggerLandingNoise,
  type MovementMode,
  type MovementModeInput,
  type NoiseState,
  type StaminaState,
} from '../lib/movement';
import {
  FORBIDDEN_BOOK_DATA,
  FORBIDDEN_BOOK_KEY,
  getLoreLettersForChunk,
} from '../lib/lore';
import { formatKeyLabel, isCodeForAction, matchesKeyAction } from '../lib/uxAccess';
import {
  useVeyluneStore,
  type HoveredBookSlot,
  type HoveredInteractable,
} from '../store/useVeyluneStore';
import {
  playBreath,
  playFootstep,
  playHardLanding,
  updateAudioListener,
  type BreathPhase,
  type FootstepGait,
} from '../audio/audioEngine';

function findInteractable(
  obj: THREE.Object3D | null,
  instanceId?: number
): HoveredInteractable | null {
  if (obj && instanceId !== undefined && Array.isArray(obj.userData?.instancedInteractables)) {
    return (obj.userData.instancedInteractables[instanceId] as HoveredInteractable | null) ?? null;
  }
  let current = obj;
  while (current) {
    if (typeof current.userData?.letterId === 'string') {
      return {
        type: 'letter',
        id: current.userData.letterId,
        label: 'Read letter',
      };
    }
    if (current.userData?.interactable) {
      return current.userData.interactable as HoveredInteractable;
    }
    current = current.parent;
  }
  return null;
}

interface BreathPacingState {
  cooldown: number;
  phase: BreathPhase;
  heaveTime: number;
}

function syncStaminaBreathAndNoise(
  dt: number,
  staminaState: StaminaState,
  noiseState: NoiseState,
  breathState: BreathPacingState,
  gait: FootstepGait,
  movingForNoise: boolean,
  sprintingActive: boolean,
  movingForStamina: boolean,
  seated: boolean,
  currentStoreNoise: number,
  setStoreNoise: (noise: number) => void
): number {
  stepStamina(staminaState, dt, sprintingActive, movingForStamina, seated);

  let breathOffset = 0;
  if (staminaState.tired) {
    const tiredness = getTiredness(staminaState);
    breathState.cooldown -= dt;
    breathState.heaveTime += dt;
    if (breathState.cooldown <= 0) {
      playBreath(tiredness, breathState.phase);
      breathState.phase = breathState.phase === 'inhale' ? 'exhale' : 'inhale';
      breathState.cooldown = getBreathIntervalSec(tiredness);
    }
    breathOffset = Math.sin(breathState.heaveTime * 4.2) * 0.012 * tiredness;
  } else {
    breathState.cooldown = Math.min(breathState.cooldown, 0.15);
    breathState.heaveTime = 0;
  }

  const quantizedNoise = stepNoise(noiseState, dt, gait, movingForNoise, staminaState.tired);
  if (Math.abs(quantizedNoise - currentStoreNoise) >= 0.01) {
    setStoreNoise(quantizedNoise);
  }

  return breathOffset;
}

export function PlayerController() {
  const { camera, scene, gl } = useThree();
  const keysRef = useRef<Set<string>>(new Set());
  const draggingLookRef = useRef(false);
  const wasNativeLockedRef = useRef(false);
  const lookEulerRef = useRef(new THREE.Euler(0, 0, 0, 'YXZ'));

  const velocityXZ = useRef(new THREE.Vector2(0, 0));
  const velocityY = useRef(0);
  const footY = useRef(0);
  const walkCycleRef = useRef(0);
  const lastStepIndexRef = useRef(0);
  const wasAirborneRef = useRef(false);
  const staminaRef = useRef<StaminaState>(createStaminaState());
  const noiseStateRef = useRef<NoiseState>(createNoiseState());
  const breathStateRef = useRef<BreathPacingState>({
    cooldown: 0,
    phase: 'inhale',
    heaveTime: 0,
  });
  const modeInputRef = useRef<MovementModeInput>({
    wantCrouch: false,
    wantSprint: false,
    ceilingY: WALL_HEIGHT,
    footY: 0,
    canSprint: true,
  });
  const movementModeRef = useRef<MovementMode>(resolveMovementMode(modeInputRef.current));

  const raycaster = useRef(new THREE.Raycaster());
  const center = useRef(new THREE.Vector2(0, 0));
  const forward = useRef(new THREE.Vector3());
  const right = useRef(new THREE.Vector3());
  const wishDir = useRef(new THREE.Vector3());
  const listenerForward = useRef(new THREE.Vector3());
  const listenerUp = useRef(new THREE.Vector3());
  const lastHitPoint = useRef<THREE.Vector3 | null>(null);
  const tmpHitPoint = useRef(new THREE.Vector3());
  const tmpLocalPt = useRef(new THREE.Vector3());
  const tmpInstMat = useRef(new THREE.Matrix4());

  const readingLetter = useVeyluneStore((s) => s.readingLetter);
  const openBook = useVeyluneStore((s) => s.openBook);
  const placementDraft = useVeyluneStore((s) => s.placementDraft);
  const navigatorOpen = useVeyluneStore((s) => s.navigatorOpen);
  const settingsOpen = useVeyluneStore((s) => s.settingsOpen);
  const ledgerOpen = useVeyluneStore((s) => s.ledgerOpen);
  const fov = useVeyluneStore((s) => s.fov);
  const isPointerLocked = useVeyluneStore((s) => s.isPointerLocked);
  const teleportRequest = useVeyluneStore((s) => s.teleportRequest);
  const clearTeleport = useVeyluneStore((s) => s.clearTeleport);
  const setPointerLocked = useVeyluneStore((s) => s.setPointerLocked);

  useEffect(() => {
    if (camera instanceof THREE.PerspectiveCamera && Math.abs(camera.fov - fov) > 0.05) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
  }, [camera, fov]);

  useEffect(() => {
    if (!isPointerLocked) return;
    const s = useVeyluneStore.getState();
    const kb = s.keybinds;
    s.showHintOnce(
      'onboarding_controls',
      `Walk [${formatKeyLabel(kb.forward)} ${formatKeyLabel(kb.left)} ${formatKeyLabel(kb.backward)} ${formatKeyLabel(kb.right)}] · Candle [${formatKeyLabel(kb.candle)}] · Ledger [${formatKeyLabel(kb.ledger)}] · Settings [${formatKeyLabel(kb.settings)}]`,
      6.0
    );
  }, [isPointerLocked]);

  const modalOpen = Boolean(
    readingLetter || openBook || placementDraft || navigatorOpen || settingsOpen || ledgerOpen
  );

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const xRaw = params.get('x');
    const zRaw = params.get('z');
    const floorRaw = params.get('floor') ?? params.get('y');
    if (xRaw !== null && zRaw !== null) {
      const tx = Number(xRaw);
      const tz = Number(zRaw);
      const tFloor = floorRaw !== null ? Number(floorRaw) : 0;
      if (Number.isFinite(tx) && Number.isFinite(tz) && Number.isInteger(tFloor)) {
        useVeyluneStore
          .getState()
          .requestTeleport({ x: tx, floor: tFloor, z: tz, lookAt: [tx, tz] });
      }
    }
  }, []);

  useEffect(() => {
    if (!teleportRequest) return;
    const targetFloor = Math.trunc(teleportRequest.floor ?? 0);
    const baseY = targetFloor * WALL_HEIGHT;
    const [sx, sz] = findSafeSpawnNear(teleportRequest.x, teleportRequest.z, baseY);
    camera.position.set(sx, baseY + EYE_HEIGHT, sz);
    velocityXZ.current.set(0, 0);
    velocityY.current = 0;
    footY.current = baseY;
    wasAirborneRef.current = false;
    staminaRef.current.stamina = MAX_STAMINA;
    staminaRef.current.exhausted = false;
    staminaRef.current.tired = false;
    noiseStateRef.current.current = 0;
    noiseStateRef.current.spike = 0;
    breathStateRef.current.cooldown = 0;
    breathStateRef.current.heaveTime = 0;

    if (teleportRequest.lookAt) {
      const [lx, lz] = teleportRequest.lookAt;
      if (Math.hypot(lx - sx, lz - sz) > 0.25) {
        camera.lookAt(lx, baseY + 1.2, lz);
      }
    }
    const { cx, cy, cz } = getChunkCoords(sx, baseY + EYE_HEIGHT, sz);
    const state = useVeyluneStore.getState();
    state.setCrouching(false);
    state.setNoise(0);
    state.setCurrentChunk(cx, cz, cy);
    state.setPlayerCoords(Math.round(sx), Math.round(sz));
    clearTeleport();
  }, [teleportRequest, camera, clearTeleport]);

  useEffect(() => {
    if (modalOpen && document.pointerLockElement) {
      document.exitPointerLock();
    }
  }, [modalOpen]);

  useEffect(() => {
    const triggerInteract = () => {
      const state = useVeyluneStore.getState();
      if (
        !state.isPointerLocked ||
        state.readingLetter ||
        state.openBook ||
        state.placementDraft ||
        state.navigatorOpen ||
        state.settingsOpen ||
        state.ledgerOpen
      ) {
        return;
      }

      const target = state.hoveredInteractable;

      if (!target && state.seatedChair) {
        const [rx, rz] = findSafeSpawnNear(
          state.seatedChair.returnPos[0],
          state.seatedChair.returnPos[1]
        );
        camera.position.set(rx, EYE_HEIGHT, rz);
        state.standUp();
        return;
      }

      if (!target) return;

      const hitPos = lastHitPoint.current ?? camera.position;
      const { cx, cz } = getChunkCoords(hitPos.x, hitPos.y, hitPos.z);

      if (target.type === 'letter') {
        // Search player-written letters, unlocked secret letters, AND scattered lore letters
        let letter =
          state.letters.find((l) => l.id === target.id) ??
          state.secretLetters.find((l) => l.id === target.id);

        if (!letter) {
          const [pcx, pcz] = state.currentChunk;
          for (let dx = -1; dx <= 1 && !letter; dx++) {
            for (let dz = -1; dz <= 1 && !letter; dz++) {
              const foundLore = getLoreLettersForChunk(
                pcx + dx,
                pcz + dz,
                state.currentFloor
              ).find((l) => l.id === target.id);
              if (foundLore) letter = foundLore;
            }
          }
        }

        if (letter) {
          keysRef.current.clear();
          state.openLetter(letter);
        }
        return;
      }

      if (target.type === 'light') {
        state.toggleLight(target.id, cx, cz);
        return;
      }

      if (target.type === 'drawer') {
        state.toggleDrawer(target.id, cx, cz);
        return;
      }

      if (target.type === 'plaque') {
        state.inspectPlaque(target.id);
        return;
      }

      if (target.type === 'chair') {
        if (state.seatedChair?.chairId === target.id) {
          const [rx, rz] = findSafeSpawnNear(
            state.seatedChair.returnPos[0],
            state.seatedChair.returnPos[1]
          );
          camera.position.set(rx, EYE_HEIGHT, rz);
          state.standUp();
          return;
        }
        const seatPos = target.data?.seatPos as [number, number, number];
        const lookAt = target.data?.lookAt as [number, number];
        if (seatPos && lookAt) {
          keysRef.current.clear();
          velocityXZ.current.set(0, 0);
          state.sitOnChair({
            chairId: target.id,
            seatPos,
            lookAt,
            returnPos: [camera.position.x, camera.position.z],
          });
          camera.position.set(seatPos[0], seatPos[1], seatPos[2]);
          camera.lookAt(lookAt[0], seatPos[1] - 0.12, lookAt[1]);
        }
        return;
      }

      if (target.type === 'bookshelf' && state.hoveredBookSlot) {
        const slot = state.hoveredBookSlot;
        const existing = state.editedBooks[slot.bookKey];
        const isForbidden = slot.bookKey === FORBIDDEN_BOOK_KEY;
        const fallback = getBookPassage(slot.bookKey);

        keysRef.current.clear();
        state.openBookModal({
          bookKey: slot.bookKey,
          shelfId: slot.shelfId,
          cx: slot.cx,
          cz: slot.cz,
          side: slot.side,
          row: slot.row,
          col: slot.col,
          title: existing
            ? existing.title
            : isForbidden
              ? FORBIDDEN_BOOK_DATA.title
              : fallback.title,
          author: existing
            ? existing.author || 'Anonymous'
            : isForbidden
              ? FORBIDDEN_BOOK_DATA.author
              : fallback.author,
          content: existing
            ? existing.content
            : isForbidden
              ? FORBIDDEN_BOOK_DATA.content
              : fallback.excerpt,
          isEdited: Boolean(existing),
        });
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const state = useVeyluneStore.getState();

      if (e.code === 'Escape') {
        if (state.navigatorOpen) state.setNavigatorOpen(false);
        else if (state.settingsOpen) state.setSettingsOpen(false);
        else if (state.ledgerOpen) state.setLedgerOpen(false);
        else if (state.openBook) state.closeBook();
        else if (state.isPointerLocked && !document.pointerLockElement) {
          keysRef.current.clear();
          velocityXZ.current.set(0, 0);
          noiseStateRef.current.current = 0;
          noiseStateRef.current.spike = 0;
          state.setNoise(0);
          state.setPointerLocked(false);
        }
        return;
      }

      if (
        state.readingLetter ||
        state.openBook ||
        state.placementDraft ||
        state.navigatorOpen ||
        state.settingsOpen ||
        state.ledgerOpen
      ) {
        return;
      }

      const code = e.code;
      const kb = state.keybinds;
      if (isCodeForAction(code, 'navigator', kb)) {
        keysRef.current.clear();
        state.setNavigatorOpen(true);
        return;
      }

      if (isCodeForAction(code, 'settings', kb)) {
        keysRef.current.clear();
        state.setSettingsOpen(true);
        return;
      }

      if (isCodeForAction(code, 'ledger', kb)) {
        keysRef.current.clear();
        state.setLedgerOpen(true);
        return;
      }

      keysRef.current.add(code);

      if (!state.isPointerLocked) return;

      if (isCodeForAction(code, 'candle', kb)) {
        state.toggleCandle();
        return;
      }

      if (isCodeForAction(code, 'interact', kb)) {
        triggerInteract();
        return;
      }

      if (isCodeForAction(code, 'jump', kb)) {
        if (state.seatedChair) {
          const baseY = state.currentFloor * WALL_HEIGHT;
          const [rx, rz] = findSafeSpawnNear(
            state.seatedChair.returnPos[0],
            state.seatedChair.returnPos[1],
            baseY
          );
          camera.position.set(rx, baseY + EYE_HEIGHT, rz);
          footY.current = baseY;
          state.setCrouching(false);
          state.standUp();
        } else if (footY.current <= state.currentFloor * WALL_HEIGHT + 0.01) {
          const keys = keysRef.current;
          const ceilingY = getCeilingClearanceAt(
            camera.position.x,
            camera.position.z,
            footY.current + 0.5
          );
          const mode = resolveMovementMode(
            {
              wantCrouch: matchesKeyAction(keys, 'crouch', kb),
              wantSprint: matchesKeyAction(keys, 'sprint', kb),
              ceilingY,
              footY: footY.current,
              canSprint: !staminaRef.current.exhausted,
            },
            movementModeRef.current
          );
          if (mode.canJump) {
            velocityY.current = JUMP_VELOCITY;
          }
        }
        return;
      }

      if (isCodeForAction(code, 'write', kb)) {
        keysRef.current.clear();

        if (state.seatedChair) {
          state.startWriting({ mode: 'drifting' });
          return;
        }

        raycaster.current.setFromCamera(center.current, camera);
        const hits = raycaster.current.intersectObjects(scene.children, true);
        const surfaceHit = hits.find(
          (h) => h.distance >= 0.72 && h.distance <= 3.8 && h.object.userData?.placeable === true && h.face
        );

        let position: [number, number, number];
        let rotation: [number, number, number];
        let placementType: 'surface' | 'floating';

        if (surfaceHit && surfaceHit.face) {
          const worldNormal = surfaceHit.face.normal.clone();
          if (
            surfaceHit.instanceId !== undefined &&
            (surfaceHit.object as THREE.InstancedMesh).isInstancedMesh
          ) {
            (surfaceHit.object as THREE.InstancedMesh).getMatrixAt(
              surfaceHit.instanceId,
              tmpInstMat.current
            );
            worldNormal.transformDirection(tmpInstMat.current);
          }
          worldNormal.transformDirection(surfaceHit.object.matrixWorld).normalize();
          const p = surfaceHit.point.clone().addScaledVector(worldNormal, 0.018);
          position = [p.x, p.y, p.z];
          placementType = 'surface';

          if (worldNormal.y > 0.8) {
            const yaw = Math.atan2(camera.position.x - p.x, camera.position.z - p.z);
            const qYaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
            const qFlat = new THREE.Quaternion().setFromAxisAngle(
              new THREE.Vector3(1, 0, 0),
              -Math.PI / 2
            );
            const euler = new THREE.Euler().setFromQuaternion(qYaw.multiply(qFlat), 'XYZ');
            rotation = [euler.x, euler.y, euler.z];
          } else {
            const yaw = Math.atan2(worldNormal.x, worldNormal.z);
            rotation = [0, yaw, 0];
          }
        } else {
          const dir = new THREE.Vector3();
          camera.getWorldDirection(dir);
          const p = camera.position.clone().addScaledVector(dir, 1.6);
          const yaw = Math.atan2(-dir.x, -dir.z);
          position = [p.x, Math.max(0.55, p.y), p.z];
          rotation = [0, yaw, 0];
          placementType = 'floating';
        }

        state.startWriting({ mode: 'placed', position, rotation, placementType });
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.code);
    };

    const onMouseDown = (e: MouseEvent) => {
      if (e.button === 0) {
        const state = useVeyluneStore.getState();
        if (state.isPointerLocked && !document.pointerLockElement) {
          draggingLookRef.current = true;
        }
      }
      if (e.button === 2) {
        e.preventDefault();
        triggerInteract();
      }
    };

    const onMouseUp = () => {
      draggingLookRef.current = false;
    };

    const onMouseMove = (e: MouseEvent) => {
      const state = useVeyluneStore.getState();
      if (
        !state.isPointerLocked ||
        state.readingLetter ||
        state.openBook ||
        state.placementDraft ||
        state.navigatorOpen ||
        state.settingsOpen ||
        state.ledgerOpen
      ) {
        return;
      }
      const nativeLocked = document.pointerLockElement === gl.domElement;
      if (!nativeLocked && !draggingLookRef.current) return;
      const sens = (nativeLocked ? 0.0022 : 0.0042) * state.mouseSensitivity;
      lookEulerRef.current.setFromQuaternion(camera.quaternion, 'YXZ');
      lookEulerRef.current.y -= e.movementX * sens;
      lookEulerRef.current.x = Math.max(
        -Math.PI / 2 + 0.06,
        Math.min(Math.PI / 2 - 0.06, lookEulerRef.current.x - e.movementY * sens)
      );
      camera.quaternion.setFromEuler(lookEulerRef.current);
    };

    const onPointerLockChange = () => {
      const locked = document.pointerLockElement === gl.domElement;
      if (locked) {
        wasNativeLockedRef.current = true;
        setPointerLocked(true);
      } else if (wasNativeLockedRef.current) {
        wasNativeLockedRef.current = false;
        keysRef.current.clear();
        velocityXZ.current.set(0, 0);
        noiseStateRef.current.current = 0;
        noiseStateRef.current.spike = 0;
        useVeyluneStore.getState().setNoise(0);
        setPointerLocked(false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);
    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('pointerlockchange', onPointerLockChange);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('pointerlockchange', onPointerLockChange);
    };
  }, [camera, scene, gl, setPointerLocked]);

  useFrame((_, delta) => {
    camera.getWorldDirection(listenerForward.current);
    listenerUp.current.set(0, 1, 0).applyQuaternion(camera.quaternion).normalize();
    updateAudioListener(
      camera.position.x,
      camera.position.y,
      camera.position.z,
      listenerForward.current.x,
      listenerForward.current.y,
      listenerForward.current.z,
      listenerUp.current.x,
      listenerUp.current.y,
      listenerUp.current.z
    );

    const state = useVeyluneStore.getState();
    if (
      !state.isPointerLocked ||
      state.readingLetter ||
      state.openBook ||
      state.placementDraft ||
      state.navigatorOpen ||
      state.settingsOpen ||
      state.ledgerOpen
    ) {
      if (state.isSprinting) state.setSprinting(false);
      return;
    }

    const dt = Math.min(delta, 0.05);
    const keys = keysRef.current;

    if (
      keys.has('ArrowLeft') ||
      keys.has('ArrowRight') ||
      keys.has('ArrowUp') ||
      keys.has('ArrowDown')
    ) {
      lookEulerRef.current.setFromQuaternion(camera.quaternion, 'YXZ');
      if (keys.has('ArrowLeft')) lookEulerRef.current.y += 1.8 * dt;
      if (keys.has('ArrowRight')) lookEulerRef.current.y -= 1.8 * dt;
      if (keys.has('ArrowUp')) {
        lookEulerRef.current.x = Math.min(Math.PI / 2 - 0.06, lookEulerRef.current.x + 1.2 * dt);
      }
      if (keys.has('ArrowDown')) {
        lookEulerRef.current.x = Math.max(-Math.PI / 2 + 0.06, lookEulerRef.current.x - 1.2 * dt);
      }
      camera.quaternion.setFromEuler(lookEulerRef.current);
    }

    const kb = state.keybinds;
    if (state.seatedChair) {
      if (
        matchesKeyAction(keys, 'forward', kb) ||
        matchesKeyAction(keys, 'backward', kb) ||
        matchesKeyAction(keys, 'left', kb) ||
        matchesKeyAction(keys, 'right', kb)
      ) {
        const [rx, rz] = findSafeSpawnNear(
          state.seatedChair.returnPos[0],
          state.seatedChair.returnPos[1]
        );
        camera.position.set(rx, EYE_HEIGHT, rz);
        state.setCrouching(false);
        state.standUp();
      } else {
        camera.position.set(
          state.seatedChair.seatPos[0],
          THREE.MathUtils.lerp(camera.position.y, state.seatedChair.seatPos[1], 0.2),
          state.seatedChair.seatPos[2]
        );
      }
      syncStaminaBreathAndNoise(
        dt,
        staminaRef.current,
        noiseStateRef.current,
        breathStateRef.current,
        'walk',
        false,
        false,
        false,
        true,
        state.noise,
        state.setNoise
      );
    } else {
      const wantCrouch = matchesKeyAction(keys, 'crouch', kb);
      const wantSprint = matchesKeyAction(keys, 'sprint', kb);
      const ceilingBefore = getCeilingClearanceAt(
        camera.position.x,
        camera.position.z,
        footY.current + 0.5
      );
      const modeInput = modeInputRef.current;
      modeInput.wantCrouch = wantCrouch;
      modeInput.wantSprint = wantSprint;
      modeInput.ceilingY = ceilingBefore;
      modeInput.footY = footY.current;
      modeInput.canSprint = !staminaRef.current.exhausted;
      const mode = resolveMovementMode(modeInput, movementModeRef.current);
      if (state.isCrouching !== mode.crouching) {
        state.setCrouching(mode.crouching);
      }

      camera.getWorldDirection(forward.current);
      forward.current.y = 0;
      forward.current.normalize();
      right.current.crossVectors(forward.current, camera.up).normalize();

      wishDir.current.set(0, 0, 0);
      if (matchesKeyAction(keys, 'forward', kb)) wishDir.current.add(forward.current);
      if (matchesKeyAction(keys, 'backward', kb)) wishDir.current.sub(forward.current);
      if (matchesKeyAction(keys, 'right', kb)) wishDir.current.add(right.current);
      if (matchesKeyAction(keys, 'left', kb)) wishDir.current.sub(right.current);

      const floorProfile = getFloorProfile(state.currentFloor);
      const maxSpeed =
        mode.maxSpeed * (floorProfile.rule === 'Flood' ? 0.84 : 1.0);

      const preSurface = sampleWalkableGround(
        camera.position.x,
        footY.current,
        camera.position.z
      );
      const onGroundBefore =
        preSurface.mode !== 'flat' || footY.current <= preSurface.floorSupportY + 0.05;

      if (wishDir.current.lengthSq() > 0) {
        wishDir.current.normalize();
        const accel = onGroundBefore ? 34.0 : 12.0;
        velocityXZ.current.x += wishDir.current.x * accel * dt;
        velocityXZ.current.y += wishDir.current.z * accel * dt;
        const speedNow = velocityXZ.current.length();
        if (speedNow > maxSpeed) {
          velocityXZ.current.multiplyScalar(maxSpeed / speedNow);
        }
      } else {
        const drag = Math.exp(-(onGroundBefore ? 11.5 : 2.0) * dt);
        velocityXZ.current.multiplyScalar(drag);
        if (velocityXZ.current.lengthSq() < 0.001) velocityXZ.current.set(0, 0);
      }

      const nextX = camera.position.x + velocityXZ.current.x * dt;
      if (!isWorldBlocked(nextX, camera.position.z, mode.playerHeight, footY.current)) {
        camera.position.x = nextX;
      } else {
        velocityXZ.current.x = 0;
      }

      const nextZ = camera.position.z + velocityXZ.current.y * dt;
      if (!isWorldBlocked(camera.position.x, nextZ, mode.playerHeight, footY.current)) {
        camera.position.z = nextZ;
      } else {
        velocityXZ.current.y = 0;
      }

      const vSample = sampleWalkableGround(
        camera.position.x,
        footY.current,
        camera.position.z
      );
      const preImpactVelY = velocityY.current;
      let grounded = false;

      if (vSample.mode === 'ladder' && vSample.transition) {
        const climbInput =
          (keys.has('KeyW') || keys.has('Space') ? 1 : 0) -
          (keys.has('KeyS') || wantCrouch ? 1 : 0);
        velocityY.current = climbInput * 4.2;
        footY.current = Math.max(
          vSample.transition.baseY,
          Math.min(vSample.transition.topY + 0.05, footY.current + velocityY.current * dt)
        );
        grounded = true;
      } else {
        velocityY.current -= GRAVITY * dt;
        footY.current += velocityY.current * dt;
        const supportY =
          vSample.mode === 'ramp'
            ? vSample.surfaceY
            : vSample.floorSupportY;
        if (footY.current < supportY) {
          footY.current = supportY;
          velocityY.current = 0;
          grounded = true;
        } else if (vSample.mode === 'ramp' && Math.abs(footY.current - supportY) <= 0.25 && velocityY.current <= 0) {
          footY.current = supportY;
          velocityY.current = 0;
          grounded = true;
        } else {
          const ceilingAfter = getCeilingClearanceAt(
            camera.position.x,
            camera.position.z,
            footY.current + 0.5
          );
          const maxFootY = getMaxFootY(mode.playerHeight, ceilingAfter);
          if (footY.current > maxFootY) {
            footY.current = maxFootY;
            if (velocityY.current > 0) velocityY.current = 0;
          }
          grounded = footY.current <= supportY + 0.02;
        }
      }
      const gait: FootstepGait = mode.gait;

      if (wasAirborneRef.current && grounded) {
        const impactSpeed = Math.max(0, -preImpactVelY);
        const landingKind = classifyLanding(impactSpeed);
        const surface = getSurfaceAt(camera.position.x, camera.position.z, state.currentFloor);
        if (landingKind === 'hard') {
          playHardLanding(surface);
          triggerLandingNoise(noiseStateRef.current, 'hard', mode.crouching);
          state.triggerDreadSignal('hard_landing', 'Hard landing');
        } else {
          playFootstep(surface, gait);
          if (landingKind === 'soft') {
            triggerLandingNoise(noiseStateRef.current, 'soft', mode.crouching);
          }
        }
      }
      wasAirborneRef.current = !grounded;

      const speedMag = velocityXZ.current.length();
      const sprintingNow = mode.sprinting && speedMag > 0.25;
      if (state.isSprinting !== sprintingNow) {
        state.setSprinting(sprintingNow);
      }
      if (sprintingNow && floorProfile.rule === 'Silence') {
        state.triggerDreadSignal(
          'rule_broken',
          'Sprinting breaks the Silence floor rule',
          `silence_sprint:${Math.floor(camera.position.x / 4)}_${Math.floor(state.directorSessionTimeSec / 3)}`
        );
      }
      const breathOffset = syncStaminaBreathAndNoise(
        dt,
        staminaRef.current,
        noiseStateRef.current,
        breathStateRef.current,
        gait,
        grounded && speedMag > 0.2,
        sprintingNow,
        speedMag > 0.25,
        false,
        state.noise,
        state.setNoise
      );
      if (speedMag > 0.2 && grounded) {
        walkCycleRef.current += dt * (speedMag * 1.65);
        const stepIdx = Math.floor(walkCycleRef.current / Math.PI);
        if (stepIdx > lastStepIndexRef.current) {
          lastStepIndexRef.current = stepIdx;
          playFootstep(getSurfaceAt(camera.position.x, camera.position.z, state.currentFloor), gait);
        }
      } else {
        lastStepIndexRef.current = Math.floor(walkCycleRef.current / Math.PI);
      }
      const bobScale = state.reduceHeadBob ? 0 : 1;
      const bob =
        grounded && speedMag > 0.2
          ? Math.sin(walkCycleRef.current) * mode.bobAmplitude * bobScale
          : 0;
      const heightAlpha = 1 - Math.exp(-14.0 * dt);
      camera.position.y = THREE.MathUtils.lerp(
        camera.position.y,
        mode.eyeHeight + footY.current + bob + breathOffset * bobScale,
        heightAlpha
      );

      const rx = Math.round(camera.position.x);
      const rz = Math.round(camera.position.z);
      if (rx !== state.playerCoords[0] || rz !== state.playerCoords[1]) {
        state.setPlayerCoords(rx, rz);
      }

      const { cx, cy, cz } = getChunkCoords(camera.position.x, footY.current + 0.5, camera.position.z);
      if (
        cx !== state.currentChunk[0] ||
        cz !== state.currentChunk[1] ||
        cy !== state.currentFloor
      ) {
        state.setCurrentChunk(cx, cz, cy);
      }
    }

    // Dead-center raycasting (no offset, no lantern self-blocking, no sliding-book flicker)
    raycaster.current.setFromCamera(center.current, camera);
    const hits = raycaster.current.intersectObjects(scene.children, true);
    let found: HoveredInteractable | null = null;
    let bookSlot: HoveredBookSlot | null = null;
    lastHitPoint.current = null;

    for (const hit of hits) {
      if (hit.distance > 9.5) break;
      if (hit.distance < 0.72) continue;

      const item = findInteractable(hit.object, hit.instanceId);
      if (!item) {
        const mat = (hit.object as THREE.Mesh).material as THREE.Material | undefined;
        if (mat && !mat.transparent) break;
        continue;
      }

      const maxReach = item.type === 'light' ? 9.5 : 4.2;
      if (hit.distance <= maxReach) {
        found = item;
        lastHitPoint.current = tmpHitPoint.current.copy(hit.point);

        if (item.type === 'bookshelf') {
          const localPt = tmpLocalPt.current.copy(hit.point);
          hit.object.worldToLocal(localPt);
          if (
            hit.instanceId !== undefined &&
            (hit.object as THREE.InstancedMesh).isInstancedMesh
          ) {
            (hit.object as THREE.InstancedMesh).getMatrixAt(
              hit.instanceId,
              tmpInstMat.current
            );
            tmpInstMat.current.invert();
            localPt.applyMatrix4(tmpInstMat.current);
          }
          const side = localPt.x >= 0 ? 1 : -1;
          const row = Math.max(0, Math.min(4, Math.floor((localPt.y + 2.4) / 0.96)));
          const col = Math.max(0, Math.min(9, Math.floor((localPt.z + 1.25) / 0.25)));
          const bookKey = `${item.id}_s${side > 0 ? 'p' : 'n'}_r${row}_c${col}`;
          const existing = state.editedBooks[bookKey];
          const isForbidden = bookKey === FORBIDDEN_BOOK_KEY;
          const fallback = getBookPassage(bookKey);

          bookSlot = {
            bookKey,
            shelfId: item.id,
            cx: (item.data?.cx as number) ?? state.currentChunk[0],
            cz: (item.data?.cz as number) ?? state.currentChunk[1],
            side,
            row,
            col,
          };

          found = {
            ...item,
            id: bookKey,
            label: existing
              ? existing.title
              : isForbidden
                ? FORBIDDEN_BOOK_DATA.title
                : fallback.title,
          };
        }
        break;
      }
    }

    state.setHoveredInteractable(found);
    state.setHoveredBookSlot(bookSlot);
  });

  return null;
}
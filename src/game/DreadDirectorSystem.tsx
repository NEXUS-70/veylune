import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import * as THREE from 'three';
import {
  DIRECTOR_TICK_SEC,
  sampleRoomLightingStatus,
  type DreadSignalsInput,
  type RoomLightingStatus,
} from '../lib/dreadDirector';
import { getFloorProfile } from '../lib/floorProfile';
import { getSeventhFloorLandmark } from '../lib/landmarks';
import { useVeyluneStore } from '../store/useVeyluneStore';

/**
 * 10 Hz Dread Director ticker component inside the R3F scene.
 * Ticks only while actively playing (pointer locked and no modal open) with zero per-frame allocations.
 */
export function DreadDirectorSystem() {
  const accumRef = useRef(0);
  const forwardRef = useRef(new THREE.Vector3());
  const prevPosRef = useRef({ x: 0, z: 4, initialized: false });
  const lastClockWindowRef = useRef(-1);
  const lightingRef = useRef<RoomLightingStatus>({
    roomHasLights: false,
    roomLitCount: 0,
    roomTotalLights: 0,
    nearestLitLightDist: Infinity,
  });
  const signalsRef = useRef<DreadSignalsInput>({
    candleLit: true,
    flameLevel: 1,
    waxLevel: 1,
    roomHasLights: true,
    roomLitCount: 1,
    nearestLitLightDist: 0,
    sprinting: false,
    seated: false,
    floor: 0,
    activeWards: 0,
    wards: undefined,
    archivistWardActive: false,
    markedObjectDist: Infinity,
    markedObjectLineOfSight: false,
    playerX: 0,
    playerZ: 4,
    playerYaw: 0,
    playerMoving: false,
    readingOrMenu: false,
    chunkX: 0,
    chunkZ: 0,
    canSpawnHaunting: true,
    canTriggerHell: true,
    openDrawers: undefined,
  });

  useFrame(({ camera }, delta) => {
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
      prevPosRef.current.initialized = false;
      return;
    }

    accumRef.current += Math.min(delta, 0.1);
    if (accumRef.current < DIRECTOR_TICK_SEC) return;

    const [cx, cz] = state.currentChunk;
    sampleRoomLightingStatus(
      camera.position.x,
      camera.position.z,
      cx,
      cz,
      state.extinguishedLights,
      lightingRef.current
    );

    camera.getWorldDirection(forwardRef.current);
    forwardRef.current.y = 0;
    const yaw =
      forwardRef.current.lengthSq() > 0.001
        ? Math.atan2(forwardRef.current.x, forwardRef.current.z)
        : 0;

    const prev = prevPosRef.current;
    const movedDist = prev.initialized
      ? Math.hypot(camera.position.x - prev.x, camera.position.z - prev.z)
      : 0;
    prev.x = camera.position.x;
    prev.z = camera.position.z;
    prev.initialized = true;

    const sig = signalsRef.current;
    sig.candleLit = state.candleLit;
    sig.flameLevel = state.candleLit ? 1 : 0;
    sig.waxLevel = 1;
    sig.roomHasLights = lightingRef.current.roomHasLights;
    sig.roomLitCount = lightingRef.current.roomLitCount;
    sig.nearestLitLightDist = lightingRef.current.nearestLitLightDist;
    let warmWards = 0;
    let hasArchivistWard = false;
    for (let i = 0; i < state.wards.length; i++) {
      const w = state.wards[i];
      if (!w.dormant && w.warmthSec > 0 && w.charges > 0) {
        warmWards += 1;
        if (w.id === 'ward_archivist') hasArchivistWard = true;
      }
    }

    sig.sprinting = state.isSprinting;
    sig.seated = Boolean(state.seatedChair);
    sig.floor = state.currentFloor;
    sig.activeWards = warmWards;
    sig.wards = state.wards;
    sig.archivistWardActive = hasArchivistWard;
    sig.markedObjectDist = Infinity;
    sig.markedObjectLineOfSight = false;
    sig.playerX = camera.position.x;
    sig.playerZ = camera.position.z;
    sig.playerYaw = yaw;
    sig.playerMoving = !state.seatedChair && (state.isSprinting || movedDist > 0.03);
    sig.readingOrMenu = false;
    sig.chunkX = cx;
    sig.chunkZ = cz;
    sig.canSpawnHaunting = !state.seatedChair && !state.hellActive;
    sig.canTriggerHell = !state.seatedChair;
    sig.openDrawers = state.openDrawers;

    let steps = 0;
    while (accumRef.current >= DIRECTOR_TICK_SEC && steps < 5) {
      accumRef.current -= DIRECTOR_TICK_SEC;
      state.tickDreadDirector(DIRECTOR_TICK_SEC, sig);
      state.tickActiveTasks(DIRECTOR_TICK_SEC, cx, cz);
      state.tickWardWarmth(DIRECTOR_TICK_SEC);
      steps += 1;
    }
    if (accumRef.current >= DIRECTOR_TICK_SEC) {
      accumRef.current %= DIRECTOR_TICK_SEC;
    }

    const profile = getFloorProfile(state.currentFloor);
    const landmark = getSeventhFloorLandmark(state.currentFloor);
    if (profile.rule === 'Clock' || landmark?.kind === 'clock_floor_13_chimes') {
      const windowIdx = Math.floor(state.directorSessionTimeSec / 24);
      if (windowIdx > 0 && windowIdx !== lastClockWindowRef.current) {
        lastClockWindowRef.current = windowIdx;
        const chimeMod = ((windowIdx - 1) % 13) + 1;
        state.triggerDreadSignal(
          'eerie_letter',
          landmark?.kind === 'clock_floor_13_chimes'
            ? `Clock Floor chime ${chimeMod}/13 tolls`
            : `Clock chime #${windowIdx} tolls`,
          `clock:${state.currentFloor}:${windowIdx}`
        );
      }
    }
  });

  return null;
}

import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import {
  DIRECTOR_TICK_SEC,
  sampleRoomLightingStatus,
  type DreadSignalsInput,
  type RoomLightingStatus,
} from '../lib/dreadDirector';
import { useVeyluneStore } from '../store/useVeyluneStore';

/**
 * 10 Hz Dread Director ticker component inside the R3F scene.
 * Ticks only while actively playing (pointer locked and no modal open) with zero per-frame allocations.
 */
export function DreadDirectorSystem() {
  const accumRef = useRef(0);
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
    markedObjectDist: Infinity,
    markedObjectLineOfSight: false,
  });

  useFrame(({ camera }, delta) => {
    const state = useVeyluneStore.getState();
    if (
      !state.isPointerLocked ||
      state.readingLetter ||
      state.openBook ||
      state.placementDraft ||
      state.navigatorOpen
    ) {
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

    const sig = signalsRef.current;
    sig.candleLit = state.candleLit;
    sig.flameLevel = state.candleLit ? 1 : 0;
    sig.waxLevel = 1;
    sig.roomHasLights = lightingRef.current.roomHasLights;
    sig.roomLitCount = lightingRef.current.roomLitCount;
    sig.nearestLitLightDist = lightingRef.current.nearestLitLightDist;
    sig.sprinting = state.isSprinting;
    sig.seated = Boolean(state.seatedChair);
    sig.floor = 0;
    sig.activeWards = 0;
    sig.markedObjectDist = Infinity;
    sig.markedObjectLineOfSight = false;

    let steps = 0;
    while (accumRef.current >= DIRECTOR_TICK_SEC && steps < 5) {
      accumRef.current -= DIRECTOR_TICK_SEC;
      state.tickDreadDirector(DIRECTOR_TICK_SEC, sig);
      steps += 1;
    }
    if (accumRef.current >= DIRECTOR_TICK_SEC) {
      accumRef.current %= DIRECTOR_TICK_SEC;
    }
  });

  return null;
}

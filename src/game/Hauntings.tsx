import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import {
  HAUNTING_MAX_LIFETIME_SEC,
  WATCHER_BLINK_AUDIO_COOLDOWN_SEC,
  computeWatcherBlinkState,
  evaluateWatcherBlinkAudioEdge,
  type ActiveFallingBook,
  type HauntingDismissReason,
} from '../lib/dreadDirector';
import { StillReaders } from './StillReaders';
import { hasWandererWardActive } from '../lib/wards';
import { useVeyluneStore } from '../store/useVeyluneStore';

const FALLING_BOOK_GEO = new THREE.BoxGeometry(0.26, 0.052, 0.19);
export const MAX_FALLING_BOOK_POOL = 8;

const EYE_OFFSETS: Array<[number, number, number]> = [
  [0, 0, 0],
  [-0.55, 0.32, 0.15],
  [0.62, 0.25, -0.1],
  [-0.95, -0.18, 0.22],
  [0.88, -0.28, 0.18],
  [-0.28, 0.62, -0.12],
  [0.35, -0.45, 0.1],
  [-0.68, -0.58, 0.08],
  [1.15, 0.12, -0.15],
  [-1.18, 0.22, -0.08],
];

export function Hauntings() {
  const { camera } = useThree();
  const fallingBooks = useVeyluneStore((s) => s.fallingBooks);
  const shadowRef = useRef<THREE.Group>(null);
  const eyesRef = useRef<THREE.Group>(null);
  const fallingPoolRef = useRef<THREE.InstancedMesh>(null);
  const leftEyeRefs = useRef<Array<THREE.Mesh | null>>([]);
  const rightEyeRefs = useRef<Array<THREE.Mesh | null>>([]);

  const activeIdRef = useRef<string | null>(null);
  const lookedAtRef = useRef(false);
  const seenTimerRef = useRef(0);
  const ageTimerRef = useRef(0);
  const watcherBlinkMaskRef = useRef(0);
  const lastWatcherBlinkAudioAtRef = useRef(-WATCHER_BLINK_AUDIO_COOLDOWN_SEC);

  const tmpForward = useRef(new THREE.Vector3());
  const tmpToHaunt = useRef(new THREE.Vector3());
  const tmpBookDummy = useRef(new THREE.Object3D());
  const tmpBookColor = useRef(new THREE.Color());
  const bookAgesRef = useRef<Record<string, number>>({});
  const booksRef = useRef<readonly ActiveFallingBook[]>(fallingBooks);
  booksRef.current = fallingBooks;

  const shadowMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: '#020104',
        transparent: true,
        opacity: 0.96,
      }),
    []
  );

  const eyeMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: '#e5cf94',
        toneMapped: false,
      }),
    []
  );

  const fallingBookMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        roughness: 0.86,
      }),
    []
  );

  useEffect(() => {
    return () => {
      shadowMat.dispose();
      eyeMat.dispose();
      fallingBookMat.dispose();
    };
  }, [shadowMat, eyeMat, fallingBookMat]);

  useEffect(() => {
    const pool = fallingPoolRef.current;
    if (!pool) return;
    const ages = bookAgesRef.current;
    const activeIds = new Set(fallingBooks.map((b) => b.id));
    for (const id of Object.keys(ages)) {
      if (!activeIds.has(id)) delete ages[id];
    }
    const count = Math.min(fallingBooks.length, MAX_FALLING_BOOK_POOL);
    const col = tmpBookColor.current;
    for (let i = 0; i < count; i++) {
      col.set(fallingBooks[i].color);
      pool.setColorAt(i, col);
    }
    if (pool.instanceColor) pool.instanceColor.needsUpdate = true;
    pool.count = count;
  }, [fallingBooks]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);

    // Step pooled falling book pool without React remounts or material allocations
    const pool = fallingPoolRef.current;
    const books = booksRef.current;
    if (pool && books.length > 0) {
      const dummy = tmpBookDummy.current;
      const ages = bookAgesRef.current;
      const count = Math.min(books.length, MAX_FALLING_BOOK_POOL);
      const fallDur = 0.22;
      for (let i = 0; i < count; i++) {
        const b = books[i];
        const t = (ages[b.id] = (ages[b.id] ?? 0) + dt);
        if (t < fallDur) {
          const u = t / fallDur;
          dummy.position.set(b.x, THREE.MathUtils.lerp(b.startY, b.endY, u * u), b.z);
          dummy.rotation.set((1 - u) * 0.72, b.rotY, (1 - u) * 0.38);
        } else if (t < fallDur + 0.09) {
          const bounce = (t - fallDur) / 0.09;
          dummy.position.set(b.x, b.endY + Math.sin(bounce * Math.PI) * 0.038, b.z);
          dummy.rotation.set(0, b.rotY, 0);
        } else {
          dummy.position.set(b.x, b.endY, b.z);
          dummy.rotation.set(0, b.rotY, 0);
        }
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        pool.setMatrixAt(i, dummy.matrix);
      }
      pool.count = count;
      pool.instanceMatrix.needsUpdate = true;
    }

    const state = useVeyluneStore.getState();
    const active = state.activeHaunting;

    if (
      !active ||
      !state.isPointerLocked ||
      state.readingLetter ||
      state.openBook ||
      state.placementDraft ||
      state.navigatorOpen ||
      state.settingsOpen ||
      state.ledgerOpen ||
      state.hellActive ||
      state.seatedChair
    ) {
      if (shadowRef.current) shadowRef.current.visible = false;
      if (eyesRef.current) eyesRef.current.visible = false;
      if (!active) {
        activeIdRef.current = null;
        lookedAtRef.current = false;
        seenTimerRef.current = 0;
        ageTimerRef.current = 0;
      }
      return;
    }

    if (active.id !== activeIdRef.current) {
      activeIdRef.current = active.id;
      lookedAtRef.current = active.lookedAt;
      seenTimerRef.current = 0;
      ageTimerRef.current = 0;
      watcherBlinkMaskRef.current = 0;
      lastWatcherBlinkAudioAtRef.current = -WATCHER_BLINK_AUDIO_COOLDOWN_SEC;
      shadowMat.opacity = 0.96;
      if (eyesRef.current) eyesRef.current.scale.set(1, 1, 1);
    }

    camera.getWorldDirection(tmpForward.current);
    tmpForward.current.y = 0;
    if (tmpForward.current.lengthSq() > 0.001) tmpForward.current.normalize();

    ageTimerRef.current += dt;
    tmpToHaunt.current.set(
      active.x - camera.position.x,
      0,
      active.z - camera.position.z
    );
    const dist = tmpToHaunt.current.length();
    if (dist > 0.001) tmpToHaunt.current.divideScalar(dist);

    const lookDot = tmpForward.current.dot(tmpToHaunt.current);
    const isLookingDirectly = lookDot > 0.87;

    if (isLookingDirectly) {
      seenTimerRef.current += dt;
      if (!lookedAtRef.current) {
        lookedAtRef.current = true;
        state.markHauntingLookedAt();
      }
    }

    const directViewThreshold =
      active.kind === 'eyes' && hasWandererWardActive(state.wards) ? 0.14 : 0.28;
    const directViewVanish = seenTimerRef.current > directViewThreshold;
    const lookedAwayVanish = lookedAtRef.current && lookDot < 0.72;
    const tooCloseVanish = dist < 5.5;
    const expiredVanish = ageTimerRef.current > HAUNTING_MAX_LIFETIME_SEC;

    if (tooCloseVanish && state.isSprinting && active.kind === 'eyes') {
      state.applyWardLoss('ran_past_watcher');
    }

    if (directViewVanish || lookedAwayVanish || tooCloseVanish || expiredVanish) {
      if (shadowRef.current) shadowRef.current.visible = false;
      if (eyesRef.current) eyesRef.current.visible = false;
      const reason: HauntingDismissReason = directViewVanish
        ? 'direct_view'
        : lookedAwayVanish
          ? 'looked_away'
          : tooCloseVanish
            ? 'too_close'
            : 'expired';
      activeIdRef.current = null;
      lookedAtRef.current = false;
      seenTimerRef.current = 0;
      ageTimerRef.current = 0;
      state.dismissHaunting(reason);
      return;
    }

    if (active.kind === 'shadow' && shadowRef.current) {
      shadowRef.current.visible = true;
      if (eyesRef.current) eyesRef.current.visible = false;
      shadowRef.current.position.set(active.x, active.y, active.z);
      shadowRef.current.lookAt(camera.position.x, active.y, camera.position.z);
      shadowMat.opacity = seenTimerRef.current > 0.14 ? 0.35 : 0.96;
    }

    if (active.kind === 'eyes' && eyesRef.current) {
      eyesRef.current.visible = true;
      if (shadowRef.current) shadowRef.current.visible = false;
      eyesRef.current.position.set(active.x, active.y, active.z);
      eyesRef.current.lookAt(camera.position.x, camera.position.y, camera.position.z);
      eyesRef.current.scale.set(1, 1, 1);

      const lookShut = seenTimerRef.current > 0.18 ? 0.12 : 1.0;
      const t = ageTimerRef.current;
      for (let i = 0; i < EYE_OFFSETS.length; i++) {
        const blink = computeWatcherBlinkState(t, i, active.seed);
        const leftMesh = leftEyeRefs.current[i];
        const rightMesh = rightEyeRefs.current[i];
        if (leftMesh) leftMesh.scale.set(1, Math.min(blink.leftScaleY, lookShut), 1);
        if (rightMesh) rightMesh.scale.set(1, Math.min(blink.rightScaleY, lookShut), 1);
      }

      const audioEdge = evaluateWatcherBlinkAudioEdge(
        watcherBlinkMaskRef.current,
        t,
        dist,
        active.seed,
        lastWatcherBlinkAudioAtRef.current,
        EYE_OFFSETS.length
      );
      watcherBlinkMaskRef.current = audioEdge.nextMask;
      if (audioEdge.shouldPlay && audioEdge.triggeredEyeIndex >= 0) {
        lastWatcherBlinkAudioAtRef.current = t;
        const [ox, oy, oz] = EYE_OFFSETS[audioEdge.triggeredEyeIndex] ?? [0, 0, 0];
        state.emitWatcherBlinkCue(active.x + ox, active.y + oy, active.z + oz);
      }
    }
  });

  return (
    <group>
      <group ref={shadowRef} visible={false}>
        <mesh position={[0, 2.02, 0]} material={shadowMat}>
          <sphereGeometry args={[0.17, 10, 10]} />
        </mesh>
        <mesh position={[0, 1.56, 0]} material={shadowMat}>
          <cylinderGeometry args={[0.25, 0.17, 0.72, 10]} />
        </mesh>
        <mesh position={[0, 0.68, 0]} material={shadowMat}>
          <cylinderGeometry args={[0.17, 0.34, 1.35, 10]} />
        </mesh>
        <mesh position={[-0.27, 1.24, 0]} rotation={[0, 0, 0.08]} material={shadowMat}>
          <cylinderGeometry args={[0.048, 0.036, 0.95, 6]} />
        </mesh>
        <mesh position={[0.27, 1.24, 0]} rotation={[0, 0, -0.08]} material={shadowMat}>
          <cylinderGeometry args={[0.048, 0.036, 0.95, 6]} />
        </mesh>
        <mesh position={[-0.055, 2.04, 0.155]} material={eyeMat}>
          <sphereGeometry args={[0.015, 6, 6]} />
        </mesh>
        <mesh position={[0.055, 2.04, 0.155]} material={eyeMat}>
          <sphereGeometry args={[0.015, 6, 6]} />
        </mesh>
      </group>

      <group ref={eyesRef} visible={false}>
        {EYE_OFFSETS.map(([ox, oy, oz], i) => (
          <group key={i} position={[ox, oy, oz]}>
            <mesh
              ref={(el) => {
                leftEyeRefs.current[i] = el;
              }}
              position={[-0.055, 0, 0]}
              material={eyeMat}
            >
              <sphereGeometry args={[0.022, 6, 6]} />
            </mesh>
            <mesh
              ref={(el) => {
                rightEyeRefs.current[i] = el;
              }}
              position={[0.055, 0, 0]}
              material={eyeMat}
            >
              <sphereGeometry args={[0.022, 6, 6]} />
            </mesh>
          </group>
        ))}
      </group>

      <instancedMesh
        ref={fallingPoolRef}
        args={[FALLING_BOOK_GEO, fallingBookMat, MAX_FALLING_BOOK_POOL]}
        count={0}
        frustumCulled={false}
        castShadow
        receiveShadow
        userData={{ placeable: true }}
      />

      <StillReaders />
    </group>
  );
}

import { useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import {
  HAUNTING_MAX_LIFETIME_SEC,
  type ActiveFallingBook,
  type HauntingDismissReason,
} from '../lib/dreadDirector';
import { useVeyluneStore } from '../store/useVeyluneStore';

const FALLING_BOOK_GEO = new THREE.BoxGeometry(0.26, 0.052, 0.19);

function FallingBookProp({ book }: { book: ActiveFallingBook }) {
  const meshRef = useRef<THREE.Mesh>(null);
  const ageRef = useRef(0);

  useFrame((_, delta) => {
    const mesh = meshRef.current;
    if (!mesh) return;
    ageRef.current += Math.min(delta, 0.05);
    const t = ageRef.current;
    const fallDur = 0.22;

    if (t < fallDur) {
      const u = t / fallDur;
      mesh.position.y = THREE.MathUtils.lerp(book.startY, book.endY, u * u);
      mesh.rotation.set((1 - u) * 0.72, book.rotY, (1 - u) * 0.38);
    } else if (t < fallDur + 0.09) {
      const b = (t - fallDur) / 0.09;
      mesh.position.y = book.endY + Math.sin(b * Math.PI) * 0.038;
      mesh.rotation.set(0, book.rotY, 0);
    } else {
      mesh.position.y = book.endY;
      mesh.rotation.set(0, book.rotY, 0);
    }
  });

  return (
    <mesh
      ref={meshRef}
      geometry={FALLING_BOOK_GEO}
      position={[book.x, book.startY, book.z]}
      rotation={[0.72, book.rotY, 0.38]}
      castShadow
      receiveShadow
      userData={{ placeable: true }}
    >
      <meshStandardMaterial color={book.color} roughness={0.86} />
    </mesh>
  );
}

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

  const activeIdRef = useRef<string | null>(null);
  const lookedAtRef = useRef(false);
  const seenTimerRef = useRef(0);
  const ageTimerRef = useRef(0);

  const tmpForward = useRef(new THREE.Vector3());
  const tmpToHaunt = useRef(new THREE.Vector3());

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

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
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

    const directViewVanish = seenTimerRef.current > 0.28;
    const lookedAwayVanish = lookedAtRef.current && lookDot < 0.72;
    const tooCloseVanish = dist < 5.5;
    const expiredVanish = ageTimerRef.current > HAUNTING_MAX_LIFETIME_SEC;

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
      const blinkY = seenTimerRef.current > 0.18 ? 0.12 : 1.0;
      eyesRef.current.scale.set(1, blinkY, 1);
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
            <mesh position={[-0.055, 0, 0]} material={eyeMat}>
              <sphereGeometry args={[0.022, 6, 6]} />
            </mesh>
            <mesh position={[0.055, 0, 0]} material={eyeMat}>
              <sphereGeometry args={[0.022, 6, 6]} />
            </mesh>
          </group>
        ))}
      </group>

      {fallingBooks.map((book) => (
        <FallingBookProp key={book.id} book={book} />
      ))}
    </group>
  );
}
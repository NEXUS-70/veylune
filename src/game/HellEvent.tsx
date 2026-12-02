import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { getSharedFlameGeometry, getSharedWorldFlameMaterial } from './FlameShader';
import { useVeyluneStore } from '../store/useVeyluneStore';

function HornedDemon({
  position,
  rotationY,
}: {
  position: [number, number, number];
  rotationY: number;
}) {
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <mesh position={[0, 1.55, 0]}>
        <cylinderGeometry args={[0.38, 0.22, 1.75, 8]} />
        <meshStandardMaterial color="#090204" roughness={0.9} />
      </mesh>
      <mesh position={[0, 0.52, 0]}>
        <cylinderGeometry args={[0.24, 0.44, 1.05, 8]} />
        <meshStandardMaterial color="#070102" roughness={0.95} />
      </mesh>
      <mesh position={[0, 2.66, 0]}>
        <sphereGeometry args={[0.24, 10, 10]} />
        <meshStandardMaterial color="#090204" roughness={0.85} />
      </mesh>
      <mesh position={[-0.22, 2.98, 0.04]} rotation={[0.2, 0, 0.48]}>
        <coneGeometry args={[0.07, 0.65, 6]} />
        <meshStandardMaterial color="#1a0706" roughness={0.7} />
      </mesh>
      <mesh position={[0.22, 2.98, 0.04]} rotation={[0.2, 0, -0.48]}>
        <coneGeometry args={[0.07, 0.65, 6]} />
        <meshStandardMaterial color="#1a0706" roughness={0.7} />
      </mesh>
      <mesh position={[-0.08, 2.7, 0.21]}>
        <sphereGeometry args={[0.032, 6, 6]} />
        <meshBasicMaterial color="#ff5a1f" toneMapped={false} />
      </mesh>
      <mesh position={[0.08, 2.7, 0.21]}>
        <sphereGeometry args={[0.032, 6, 6]} />
        <meshBasicMaterial color="#ff5a1f" toneMapped={false} />
      </mesh>
      <mesh position={[-0.58, 1.9, 0.16]} rotation={[-0.45, 0, 0.55]}>
        <cylinderGeometry args={[0.07, 0.04, 1.35, 6]} />
        <meshStandardMaterial color="#090204" roughness={0.9} />
      </mesh>
      <mesh position={[0.58, 1.9, 0.16]} rotation={[-0.45, 0, -0.55]}>
        <cylinderGeometry args={[0.07, 0.04, 1.35, 6]} />
        <meshStandardMaterial color="#090204" roughness={0.9} />
      </mesh>
    </group>
  );
}

export function HellEvent() {
  const { camera, scene } = useThree();
  const groupRef = useRef<THREE.Group>(null);
  const hellLightRef = useRef<THREE.PointLight>(null);

  const wasActiveRef = useRef(false);
  const centerRef = useRef(new THREE.Vector3());

  const flameGeo = useMemo(() => getSharedFlameGeometry(), []);
  const flameMat = useMemo(() => getSharedWorldFlameMaterial(), []);

  const normalBg = useMemo(() => new THREE.Color('#050408'), []);
  const normalFog = useMemo(() => new THREE.Color('#07050c'), []);
  const hellBg = useMemo(() => new THREE.Color('#1f0304'), []);
  const hellFog = useMemo(() => new THREE.Color('#300506'), []);

  const ringProps = useMemo(() => {
    const flames: Array<{ x: number; z: number; scale: number }> = [];
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      const r = 3.8 + (i % 3) * 2.1;
      flames.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, scale: 6.5 + (i % 4) * 2.5 });
    }
    const demons: Array<{ pos: [number, number, number]; rotY: number }> = [];
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + 0.4;
      const r = 6.2 + (i % 2) * 2.2;
      demons.push({
        pos: [Math.cos(a) * r, 0, Math.sin(a) * r],
        rotY: Math.atan2(-Math.cos(a), -Math.sin(a)),
      });
    }
    return { flames, demons };
  }, []);

  useEffect(() => {
    return () => {
      if (!wasActiveRef.current) return;
      wasActiveRef.current = false;
      scene.background = normalBg;
      if (scene.fog instanceof THREE.FogExp2) {
        scene.fog.color.copy(normalFog);
        scene.fog.density = 0.068;
      }
    };
  }, [normalBg, normalFog, scene]);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    const state = useVeyluneStore.getState();

    const canRender =
      state.hellActive &&
      state.isPointerLocked &&
      !state.readingLetter &&
      !state.openBook &&
      !state.placementDraft &&
      !state.navigatorOpen;

    if (!canRender) {
      if (wasActiveRef.current) {
        wasActiveRef.current = false;
        scene.background = normalBg;
        if (scene.fog instanceof THREE.FogExp2) {
          scene.fog.color.copy(normalFog);
          scene.fog.density = 0.068;
        }
      }
      if (groupRef.current) groupRef.current.visible = false;
      return;
    }

    if (!wasActiveRef.current) {
      wasActiveRef.current = true;
      centerRef.current.set(camera.position.x, 0, camera.position.z);
    }

    scene.background = hellBg;
    if (scene.fog instanceof THREE.FogExp2) {
      scene.fog.color.copy(hellFog);
      scene.fog.density = 0.085 + Math.sin(t * 22) * 0.012;
    }

    if (groupRef.current) {
      groupRef.current.visible = true;
      groupRef.current.position.copy(centerRef.current);
    }

    if (hellLightRef.current) {
      hellLightRef.current.position.set(camera.position.x, 4.2, camera.position.z);
      hellLightRef.current.intensity = 28 + Math.sin(t * 29) * 9 + Math.cos(t * 17) * 6;
    }

    camera.position.x += Math.sin(t * 48) * 0.008;
    camera.position.z += Math.cos(t * 43) * 0.008;
  });

  return (
    <group ref={groupRef} visible={false}>
      <pointLight ref={hellLightRef} color="#ff3314" intensity={30} distance={28} decay={1.6} />
      <ambientLight intensity={0.45} color="#7a0d08" />

      {ringProps.flames.map((f, i) => (
        <mesh
          key={`hf_${i}`} position={[f.x, 0, f.z]} scale={[f.scale * 0.65, f.scale, f.scale * 0.65]} geometry={flameGeo} material={flameMat} /> ))}  {ringProps.demons.map((d, i) => ( <HornedDemon key={`dem_${i}`} position={d.pos} rotationY={d.rotY} />
      ))}
    </group>
  );
}
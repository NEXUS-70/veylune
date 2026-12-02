import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { getSharedFlameGeometry, getSharedWorldFlameMaterial } from './FlameShader';
import { GeoCollector, normalizeForMerge } from './geometryUtils';
import { useVeyluneStore } from '../store/useVeyluneStore';

interface DemonAssets {
  bodyGeo: THREE.BufferGeometry | null;
  skirtGeo: THREE.BufferGeometry | null;
  hornGeo: THREE.BufferGeometry | null;
  eyeGeo: THREE.BufferGeometry | null;
  bodyMat: THREE.MeshStandardMaterial;
  skirtMat: THREE.MeshStandardMaterial;
  hornMat: THREE.MeshStandardMaterial;
  eyeMat: THREE.MeshBasicMaterial;
}

let cachedDemonAssets: DemonAssets | null = null;

function getDemonAssets(): DemonAssets {
  if (cachedDemonAssets) return cachedDemonAssets;

  const bodyCol = new GeoCollector();
  const skirtCol = new GeoCollector();
  const hornCol = new GeoCollector();
  const eyeCol = new GeoCollector();

  const gTorso = normalizeForMerge(new THREE.CylinderGeometry(0.38, 0.22, 1.75, 8));
  const gSkirt = normalizeForMerge(new THREE.CylinderGeometry(0.24, 0.44, 1.05, 8));
  const gHead = normalizeForMerge(new THREE.SphereGeometry(0.24, 10, 10));
  const gHorn = normalizeForMerge(new THREE.ConeGeometry(0.07, 0.65, 6));
  const gEye = normalizeForMerge(new THREE.SphereGeometry(0.032, 6, 6));
  const gArm = normalizeForMerge(new THREE.CylinderGeometry(0.07, 0.04, 1.35, 6));

  bodyCol.addTRS(gTorso, 0, 1.55, 0);
  bodyCol.addTRS(gHead, 0, 2.66, 0);
  bodyCol.addTRS(gArm, -0.58, 1.9, 0.16, -0.45, 0, 0.55);
  bodyCol.addTRS(gArm, 0.58, 1.9, 0.16, -0.45, 0, -0.55);
  skirtCol.addTRS(gSkirt, 0, 0.52, 0);
  hornCol.addTRS(gHorn, -0.22, 2.98, 0.04, 0.2, 0, 0.48);
  hornCol.addTRS(gHorn, 0.22, 2.98, 0.04, 0.2, 0, -0.48);
  eyeCol.addTRS(gEye, -0.08, 2.7, 0.21);
  eyeCol.addTRS(gEye, 0.08, 2.7, 0.21);

  for (const g of [gTorso, gSkirt, gHead, gHorn, gEye, gArm]) g.dispose();

  cachedDemonAssets = {
    bodyGeo: bodyCol.build(),
    skirtGeo: skirtCol.build(),
    hornGeo: hornCol.build(),
    eyeGeo: eyeCol.build(),
    bodyMat: new THREE.MeshStandardMaterial({ color: '#090204', roughness: 0.9 }),
    skirtMat: new THREE.MeshStandardMaterial({ color: '#070102', roughness: 0.95 }),
    hornMat: new THREE.MeshStandardMaterial({ color: '#1a0706', roughness: 0.7 }),
    eyeMat: new THREE.MeshBasicMaterial({ color: '#ff5a1f', toneMapped: false }),
  };
  return cachedDemonAssets;
}

export function HellEvent() {
  const { camera, scene } = useThree();
  const hellActive = useVeyluneStore((s) => s.hellActive);
  const groupRef = useRef<THREE.Group>(null);
  const hellLightRef = useRef<THREE.PointLight>(null);
  const flamesMeshRef = useRef<THREE.InstancedMesh>(null);
  const bodyMeshRef = useRef<THREE.InstancedMesh>(null);
  const skirtMeshRef = useRef<THREE.InstancedMesh>(null);
  const hornMeshRef = useRef<THREE.InstancedMesh>(null);
  const eyeMeshRef = useRef<THREE.InstancedMesh>(null);

  const wasActiveRef = useRef(false);
  const centerRef = useRef(new THREE.Vector3());

  const flameGeo = useMemo(() => getSharedFlameGeometry(), []);
  const flameMat = useMemo(() => getSharedWorldFlameMaterial(), []);
  const demonAssets = useMemo(() => getDemonAssets(), []);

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
    const dummy = new THREE.Object3D();
    if (flamesMeshRef.current) {
      for (let i = 0; i < ringProps.flames.length; i++) {
        const f = ringProps.flames[i];
        dummy.position.set(f.x, 0, f.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(f.scale * 0.65, f.scale, f.scale * 0.65);
        dummy.updateMatrix();
        flamesMeshRef.current.setMatrixAt(i, dummy.matrix);
      }
      flamesMeshRef.current.instanceMatrix.needsUpdate = true;
    }

    const demonMeshes = [
      bodyMeshRef.current,
      skirtMeshRef.current,
      hornMeshRef.current,
      eyeMeshRef.current,
    ];
    for (const m of demonMeshes) {
      if (!m) continue;
      for (let i = 0; i < ringProps.demons.length; i++) {
        const d = ringProps.demons[i];
        dummy.position.set(d.pos[0], d.pos[1], d.pos[2]);
        dummy.rotation.set(0, d.rotY, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        m.setMatrixAt(i, dummy.matrix);
      }
      m.instanceMatrix.needsUpdate = true;
    }
  }, [ringProps]);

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
      !state.navigatorOpen &&
      !state.settingsOpen &&
      !state.ledgerOpen;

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
      if (hellLightRef.current) {
        hellLightRef.current.intensity = 0;
        hellLightRef.current.visible = false;
      }
      return;
    }

    if (!wasActiveRef.current) {
      wasActiveRef.current = true;
      centerRef.current.set(camera.position.x, 0, camera.position.z);
    }

    const photoSafe = state.photosensitivityMode;

    scene.background = hellBg;
    if (scene.fog instanceof THREE.FogExp2) {
      scene.fog.color.copy(hellFog);
      scene.fog.density = photoSafe ? 0.085 : 0.085 + Math.sin(t * 22) * 0.012;
    }

    if (groupRef.current) {
      groupRef.current.visible = true;
      groupRef.current.position.copy(centerRef.current);
    }

    if (hellLightRef.current) {
      hellLightRef.current.visible = true;
      hellLightRef.current.position.set(camera.position.x, 4.2, camera.position.z);
      hellLightRef.current.intensity = photoSafe
        ? 24
        : 34 + Math.sin(t * 29) * 9 + Math.cos(t * 17) * 6;
    }

    if (!photoSafe) {
      camera.position.x += Math.sin(t * 48) * 0.008;
      camera.position.z += Math.cos(t * 43) * 0.008;
    }
  });

  return (
    <group ref={groupRef} visible={false}>
      {hellActive && (
        <pointLight ref={hellLightRef} color="#ff3314" intensity={34} distance={28} decay={1.6} />
      )}

      <instancedMesh
        ref={flamesMeshRef}
        args={[flameGeo, flameMat, ringProps.flames.length]}
        frustumCulled={false}
      />
      {demonAssets.bodyGeo && (
        <instancedMesh
          ref={bodyMeshRef}
          args={[demonAssets.bodyGeo, demonAssets.bodyMat, ringProps.demons.length]}
          frustumCulled={false}
        />
      )}
      {demonAssets.skirtGeo && (
        <instancedMesh
          ref={skirtMeshRef}
          args={[demonAssets.skirtGeo, demonAssets.skirtMat, ringProps.demons.length]}
          frustumCulled={false}
        />
      )}
      {demonAssets.hornGeo && (
        <instancedMesh
          ref={hornMeshRef}
          args={[demonAssets.hornGeo, demonAssets.hornMat, ringProps.demons.length]}
          frustumCulled={false}
        />
      )}
      {demonAssets.eyeGeo && (
        <instancedMesh
          ref={eyeMeshRef}
          args={[demonAssets.eyeGeo, demonAssets.eyeMat, ringProps.demons.length]}
          frustumCulled={false}
        />
      )}
    </group>
  );
}

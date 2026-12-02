import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { getSharedFlameGeometry, getSharedWorldFlameMaterial } from './FlameShader';
import { GeoCollector, normalizeForMerge } from './geometryUtils';
import { getFloorProfile } from '../lib/floorProfile';
import { computeHellVisualState } from '../lib/hellSetPiece';
import { floorToBaseY } from '../lib/world';
import { useVeyluneStore } from '../store/useVeyluneStore';

const NO_RAYCAST = () => {};

interface HellSetPieceAssets {
  bodyGeo: THREE.BufferGeometry | null;
  skirtGeo: THREE.BufferGeometry | null;
  hornGeo: THREE.BufferGeometry | null;
  eyeGeo: THREE.BufferGeometry | null;
  lecternWoodGeo: THREE.BufferGeometry | null;
  lecternBrassGeo: THREE.BufferGeometry | null;
  ashRingGeo: THREE.BufferGeometry;
  bodyMat: THREE.MeshStandardMaterial;
  skirtMat: THREE.MeshStandardMaterial;
  hornMat: THREE.MeshStandardMaterial;
  eyeMat: THREE.MeshBasicMaterial;
  lecternWoodMat: THREE.MeshStandardMaterial;
  lecternBrassMat: THREE.MeshStandardMaterial;
  ashRingMat: THREE.MeshBasicMaterial;
}

function buildHellSetPieceAssets(): HellSetPieceAssets {
  const bodyCol = new GeoCollector();
  const skirtCol = new GeoCollector();
  const hornCol = new GeoCollector();
  const eyeCol = new GeoCollector();
  const woodCol = new GeoCollector();
  const brassCol = new GeoCollector();

  // Horned Ones silhouette pool (same proportions as HornedOnes.tsx)
  const gTorso = normalizeForMerge(new THREE.CylinderGeometry(0.36, 0.2, 1.7, 8));
  const gSkirt = normalizeForMerge(new THREE.CylinderGeometry(0.22, 0.42, 1.0, 8));
  const gHead = normalizeForMerge(new THREE.SphereGeometry(0.22, 10, 10));
  const gHornLower = normalizeForMerge(new THREE.ConeGeometry(0.065, 0.56, 6));
  const gEye = normalizeForMerge(new THREE.SphereGeometry(0.03, 6, 6));
  const gArm = normalizeForMerge(new THREE.CylinderGeometry(0.065, 0.038, 1.3, 6));

  bodyCol.addTRS(gTorso, 0, 1.5, 0);
  bodyCol.addTRS(gHead, 0, 2.58, 0);
  bodyCol.addTRS(gArm, -0.55, 1.84, 0.14, -0.42, 0, 0.5);
  bodyCol.addTRS(gArm, 0.55, 1.84, 0.14, -0.42, 0, -0.5);
  skirtCol.addTRS(gSkirt, 0, 0.5, 0);
  hornCol.addTRS(gHornLower, -0.2, 2.88, 0.03, 0.18, 0, 0.46);
  hornCol.addTRS(gHornLower, 0.2, 2.88, 0.03, 0.18, 0, -0.46);
  eyeCol.addTRS(gEye, -0.075, 2.62, 0.19);
  eyeCol.addTRS(gEye, 0.075, 2.62, 0.19);

  // Brother Tomas's scarred cedar & brass lectern + brazier ash rim at [0, 0, -2.15]
  const gBox = normalizeForMerge(new THREE.BoxGeometry(1, 1, 1));
  const gCyl = normalizeForMerge(new THREE.CylinderGeometry(0.34, 0.44, 0.12, 10));
  const lx = 0;
  const lz = -2.15;
  woodCol.addTRS(gBox, lx, 0.56, lz, 0, 0, 0, 0.24, 1.12, 0.22);
  woodCol.addTRS(gBox, lx, 1.14, lz, 0.34, 0, 0, 0.94, 0.08, 0.58);
  woodCol.addTRS(gBox, lx, 0.05, lz, 0, 0, 0, 0.72, 0.1, 0.56);
  brassCol.addTRS(gBox, lx, 1.19, lz - 0.14, 0.34, 0, 0, 0.96, 0.04, 0.06);
  brassCol.addTRS(gBox, lx, 1.2, lz + 0.02, 0.34, 0, 0, 0.54, 0.05, 0.36);
  brassCol.addTRS(gCyl, lx, 0.12, lz, 0, 0, 0, 1, 1, 1);

  for (const g of [gTorso, gSkirt, gHead, gHornLower, gEye, gArm, gBox, gCyl]) {
    g.dispose();
  }

  const ashRingGeo = new THREE.RingGeometry(2.6, 3.35, 36);
  ashRingGeo.rotateX(-Math.PI / 2);

  return {
    bodyGeo: bodyCol.build(),
    skirtGeo: skirtCol.build(),
    hornGeo: hornCol.build(),
    eyeGeo: eyeCol.build(),
    lecternWoodGeo: woodCol.build(),
    lecternBrassGeo: brassCol.build(),
    ashRingGeo,
    bodyMat: new THREE.MeshStandardMaterial({
      color: '#090204',
      roughness: 0.92,
      emissive: '#94280b',
      emissiveIntensity: 0.18,
    }),
    skirtMat: new THREE.MeshStandardMaterial({ color: '#070102', roughness: 0.95 }),
    hornMat: new THREE.MeshStandardMaterial({
      color: '#180605',
      roughness: 0.72,
      emissive: '#d84512',
      emissiveIntensity: 0.35,
    }),
    eyeMat: new THREE.MeshBasicMaterial({ color: '#ff5a1f', toneMapped: false }),
    lecternWoodMat: new THREE.MeshStandardMaterial({
      color: '#170b08',
      roughness: 0.94,
      emissive: '#c43e10',
      emissiveIntensity: 0.32,
    }),
    lecternBrassMat: new THREE.MeshStandardMaterial({
      color: '#6b4d24',
      metalness: 0.76,
      roughness: 0.44,
      emissive: '#8f300a',
      emissiveIntensity: 0.18,
    }),
    ashRingMat: new THREE.MeshBasicMaterial({
      color: '#160705',
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
    }),
  };
}

/**
 * Brother Tomas Burn-floor story set piece:
 * - Anchors cleanly to the current Burn floor Y (`floorToBaseY(currentFloor)`).
 * - Renders Brother Tomas's scarred brass lectern, ash circle, pooled ring flames,
 *   and silhouetted Horned Ones with ZERO dynamic PointLights (FireV2 owns the fire light).
 * - Drives background, fog, flame scale, rim glow, and tremor solely from `computeHellVisualState`.
 */
export function HellEvent() {
  const { camera, scene } = useThree();
  const groupRef = useRef<THREE.Group>(null);
  const flamesGroupRef = useRef<THREE.Group>(null);
  const flamesMeshRef = useRef<THREE.InstancedMesh>(null);
  const bodyMeshRef = useRef<THREE.InstancedMesh>(null);
  const skirtMeshRef = useRef<THREE.InstancedMesh>(null);
  const hornMeshRef = useRef<THREE.InstancedMesh>(null);
  const eyeMeshRef = useRef<THREE.InstancedMesh>(null);

  const wasActiveRef = useRef(false);
  const centerRef = useRef(new THREE.Vector3());
  const yawRef = useRef(0);
  const tmpDirRef = useRef(new THREE.Vector3());
  const tmpDummyRef = useRef(new THREE.Object3D());

  const flameGeo = useMemo(() => getSharedFlameGeometry(), []);
  const flameMat = useMemo(() => getSharedWorldFlameMaterial(), []);
  const assets = useMemo(() => buildHellSetPieceAssets(), []);

  const restoreBg = useMemo(() => new THREE.Color('#0d0404'), []);
  const hellBg = useMemo(() => new THREE.Color('#190505'), []);
  const hellFog = useMemo(() => new THREE.Color('#260707'), []);

  const ringProps = useMemo(() => {
    const flames: Array<{ x: number; z: number; scale: number }> = [];
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      const r = 3.8 + (i % 3) * 2.1;
      flames.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, scale: 6.5 + (i % 4) * 2.5 });
    }
    const demons: Array<{ pos: [number, number, number]; rotY: number; phase: number }> = [];
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI * 0.5 + (i - 2) * 0.56;
      const r = 5.9 + (i % 2) * 1.9;
      demons.push({
        pos: [Math.cos(a) * r, 0, Math.sin(a) * r],
        rotY: Math.atan2(-Math.cos(a), -Math.sin(a)),
        phase: i * 1.35,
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
      if (wasActiveRef.current) {
        wasActiveRef.current = false;
        const floorHex = getFloorProfile(useVeyluneStore.getState().currentFloor).colors.fogHex;
        restoreBg.set(floorHex);
        scene.background = restoreBg.clone();
        if (scene.fog instanceof THREE.FogExp2) {
          scene.fog.color.copy(restoreBg);
          scene.fog.density = 0.068;
        }
      }
      assets.bodyGeo?.dispose();
      assets.skirtGeo?.dispose();
      assets.hornGeo?.dispose();
      assets.eyeGeo?.dispose();
      assets.lecternWoodGeo?.dispose();
      assets.lecternBrassGeo?.dispose();
      assets.ashRingGeo.dispose();
      assets.bodyMat.dispose();
      assets.skirtMat.dispose();
      assets.hornMat.dispose();
      assets.eyeMat.dispose();
      assets.lecternWoodMat.dispose();
      assets.lecternBrassMat.dispose();
      assets.ashRingMat.dispose();
    };
  }, [assets, restoreBg, scene]);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    const state = useVeyluneStore.getState();
    const isBurnFloor = getFloorProfile(state.currentFloor).rule === 'Burn';

    const canRender =
      state.hellActive &&
      isBurnFloor &&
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
        const floorHex = getFloorProfile(state.currentFloor).colors.fogHex;
        restoreBg.set(floorHex);
        scene.background = restoreBg;
        if (scene.fog instanceof THREE.FogExp2) {
          scene.fog.color.copy(restoreBg);
          scene.fog.density = 0.068;
        }
      }
      if (groupRef.current) groupRef.current.visible = false;
      return;
    }

    if (!wasActiveRef.current) {
      wasActiveRef.current = true;
      const baseY = floorToBaseY(state.currentFloor);
      centerRef.current.set(camera.position.x, baseY, camera.position.z);
      camera.getWorldDirection(tmpDirRef.current);
      yawRef.current = Math.atan2(-tmpDirRef.current.x, -tmpDirRef.current.z);
    }

    const photoSafe = state.photosensitivityMode;
    const vis = computeHellVisualState(t, photoSafe);

    hellBg.set(vis.bgHex);
    hellFog.set(vis.fogHex);
    scene.background = hellBg;
    if (scene.fog instanceof THREE.FogExp2) {
      scene.fog.color.copy(hellFog);
      scene.fog.density = vis.fogDensity;
    }

    assets.hornMat.emissiveIntensity = 0.25 + vis.rimIntensity * 0.3;
    assets.lecternWoodMat.emissiveIntensity = 0.22 + vis.rimIntensity * 0.24;

    if (flamesGroupRef.current) {
      flamesGroupRef.current.scale.set(1, vis.flameScaleMultiplier, 1);
    }

    if (groupRef.current) {
      groupRef.current.visible = true;
      groupRef.current.position.copy(centerRef.current);
      groupRef.current.rotation.set(0, yawRef.current, 0);
    }

    // 9 fps stop-motion silhouette sway (steady zero-flicker pose when photoSafe)
    const steppedTime = photoSafe ? 0 : Math.floor(t * 9) / 9;
    const dummy = tmpDummyRef.current;
    const demonMeshes = [
      bodyMeshRef.current,
      skirtMeshRef.current,
      hornMeshRef.current,
      eyeMeshRef.current,
    ];
    for (let i = 0; i < ringProps.demons.length; i++) {
      const d = ringProps.demons[i];
      const sway = photoSafe ? 0 : Math.sin(steppedTime * 1.6 + d.phase) * 0.04;
      dummy.position.set(d.pos[0], d.pos[1], d.pos[2]);
      dummy.rotation.set(sway * 0.4, d.rotY + sway, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      for (const m of demonMeshes) {
        if (m) m.setMatrixAt(i, dummy.matrix);
      }
    }
    for (const m of demonMeshes) {
      if (m) m.instanceMatrix.needsUpdate = true;
    }

    if (vis.flickerAmplitude > 0) {
      camera.position.x += vis.shakeX;
      camera.position.z += vis.shakeZ;
    }
  });

  return (
    <group ref={groupRef} visible={false}>
      <mesh
        position={[0, 0.02, 0]}
        geometry={assets.ashRingGeo}
        material={assets.ashRingMat}
        raycast={NO_RAYCAST}
      />
      {assets.lecternWoodGeo && (
        <mesh
          geometry={assets.lecternWoodGeo}
          material={assets.lecternWoodMat}
          raycast={NO_RAYCAST}
        />
      )}
      {assets.lecternBrassGeo && (
        <mesh
          geometry={assets.lecternBrassGeo}
          material={assets.lecternBrassMat}
          raycast={NO_RAYCAST}
        />
      )}

      <group ref={flamesGroupRef}>
        <instancedMesh
          ref={flamesMeshRef}
          args={[flameGeo, flameMat, ringProps.flames.length]}
          frustumCulled={false}
          raycast={NO_RAYCAST}
        />
      </group>

      {assets.bodyGeo && (
        <instancedMesh
          ref={bodyMeshRef}
          args={[assets.bodyGeo, assets.bodyMat, ringProps.demons.length]}
          frustumCulled={false}
          raycast={NO_RAYCAST}
        />
      )}
      {assets.skirtGeo && (
        <instancedMesh
          ref={skirtMeshRef}
          args={[assets.skirtGeo, assets.skirtMat, ringProps.demons.length]}
          frustumCulled={false}
          raycast={NO_RAYCAST}
        />
      )}
      {assets.hornGeo && (
        <instancedMesh
          ref={hornMeshRef}
          args={[assets.hornGeo, assets.hornMat, ringProps.demons.length]}
          frustumCulled={false}
          raycast={NO_RAYCAST}
        />
      )}
      {assets.eyeGeo && (
        <instancedMesh
          ref={eyeMeshRef}
          args={[assets.eyeGeo, assets.eyeMat, ringProps.demons.length]}
          frustumCulled={false}
          raycast={NO_RAYCAST}
        />
      )}
    </group>
  );
}

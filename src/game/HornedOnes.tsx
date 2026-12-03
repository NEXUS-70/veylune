import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { GeoCollector, normalizeForMerge } from './geometryUtils';
import { WALL_HEIGHT } from '../lib/world';
import { getFloorProfile } from '../lib/floorProfile';
import {
  HORNED_ONE_MAX_INSTANCES,
  canSpawnHornedOne,
  computeHornedOneFireBacklight,
  getHornedOneAnchorOffsets,
} from '../lib/floorCreatures';
import { hasTomasWardActive } from '../lib/wards';
import { useVeyluneStore } from '../store/useVeyluneStore';

const NO_RAYCAST = () => {};

function buildHornedAssets() {
  const bodyCol = new GeoCollector();
  const hornCol = new GeoCollector();

  const torso = normalizeForMerge(new THREE.CylinderGeometry(0.24, 0.14, 1.55, 7));
  const cloak = normalizeForMerge(new THREE.CylinderGeometry(0.16, 0.34, 0.95, 7));
  const head = normalizeForMerge(new THREE.SphereGeometry(0.18, 8, 8));
  const arm = normalizeForMerge(new THREE.CylinderGeometry(0.045, 0.025, 1.25, 5));

  bodyCol.addTRS(cloak, 0, 0.48, 0);
  bodyCol.addTRS(torso, 0, 1.48, 0);
  bodyCol.addTRS(head, 0, 2.38, 0);
  bodyCol.addTRS(arm, -0.44, 1.65, 0.1, -0.3, 0, 0.38);
  bodyCol.addTRS(arm, 0.44, 1.65, 0.1, -0.3, 0, -0.38);

  const hornLower = normalizeForMerge(new THREE.ConeGeometry(0.055, 0.46, 6));
  const hornUpper = normalizeForMerge(new THREE.ConeGeometry(0.036, 0.38, 6));
  hornCol.addTRS(hornLower, -0.15, 2.68, 0.02, 0.16, 0, 0.48);
  hornCol.addTRS(hornUpper, -0.26, 2.98, 0.06, -0.18, 0, -0.12);
  hornCol.addTRS(hornLower, 0.15, 2.68, 0.02, 0.16, 0, -0.48);
  hornCol.addTRS(hornUpper, 0.26, 2.98, 0.06, -0.18, 0, 0.12);

  for (const g of [torso, cloak, head, arm, hornLower, hornUpper]) g.dispose();

  const bodyMat = new THREE.MeshStandardMaterial({
    color: '#070304',
    roughness: 0.92,
    metalness: 0.08,
    emissive: '#d84512',
    emissiveIntensity: 0.25,
  });
  bodyMat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      float rim = pow(1.0 - clamp(abs(dot(normalize(vNormal), normalize(vViewPosition))), 0.0, 1.0), 2.4);
      totalEmissiveRadiance *= (0.12 + rim * 2.2);`
    );
  };

  const hornMat = new THREE.MeshStandardMaterial({
    color: '#110606',
    roughness: 0.72,
    metalness: 0.12,
    emissive: '#ef5b18',
    emissiveIntensity: 0.38,
  });

  return {
    bodyGeo: bodyCol.build(),
    hornGeo: hornCol.build(),
    bodyMat,
    hornMat,
  };
}

/** Devils of the Burned Archive silhouetted only against active Burn-floor fire. */
export function HornedOnes() {
  const { camera } = useThree();
  const currentFloor = useVeyluneStore((s) => s.currentFloor);
  const hellActive = useVeyluneStore((s) => s.hellActive);

  const floorProfile = useMemo(() => getFloorProfile(currentFloor), [currentFloor]);
  const isBurnFloor = floorProfile.rule === 'Burn';
  const fireActive = hellActive || isBurnFloor;
  const enabled = useMemo(() => canSpawnHornedOne(currentFloor, fireActive), [currentFloor, fireActive]);
  const offsets = useMemo(() => getHornedOneAnchorOffsets(currentFloor), [currentFloor]);

  const assets = useMemo(() => buildHornedAssets(), []);
  const bodyMeshRef = useRef<THREE.InstancedMesh>(null);
  const hornMeshRef = useRef<THREE.InstancedMesh>(null);
  const dummyRef = useRef(new THREE.Object3D());

  useEffect(() => {
    return () => {
      assets.bodyGeo?.dispose();
      assets.hornGeo?.dispose();
      assets.bodyMat.dispose();
      assets.hornMat.dispose();
    };
  }, [assets]);

  useFrame(({ clock }) => {
    const bodyMesh = bodyMeshRef.current;
    const hornMesh = hornMeshRef.current;
    if (!bodyMesh || !hornMesh) return;

    if (!enabled) {
      bodyMesh.visible = false;
      hornMesh.visible = false;
      return;
    }

    const baseFloorY = currentFloor * WALL_HEIGHT;
    const fireX = hellActive ? camera.position.x : 0;
    const fireY = baseFloorY + 1.38;
    const fireZ = hellActive ? camera.position.z : 0;

    // 9 fps stop-motion silhouette pose step
    const steppedTime = Math.floor(clock.getElapsedTime() * 9) / 9;
    const tomasProtected = hasTomasWardActive(useVeyluneStore.getState().wards);
    const dummy = dummyRef.current;
    let anyVisible = false;

    for (let i = 0; i < HORNED_ONE_MAX_INSTANCES; i++) {
      const cfg = offsets[i];
      const sway = Math.sin(steppedTime * 1.4 + cfg.phase) * 0.09;
      let ex = fireX + cfg.dx + sway;
      let ez = fireZ + cfg.dz;
      if (tomasProtected) {
        const pdx = ex - camera.position.x;
        const pdz = ez - camera.position.z;
        const pDist = Math.hypot(pdx, pdz);
        const minGlowEdge = 4.8;
        if (pDist < minGlowEdge) {
          const inv = pDist > 0.001 ? 1 / pDist : 1;
          const dirX = pDist > 0.001 ? pdx * inv : Math.cos(cfg.phase);
          const dirZ = pDist > 0.001 ? pdz * inv : Math.sin(cfg.phase);
          ex = camera.position.x + dirX * minGlowEdge;
          ez = camera.position.z + dirZ * minGlowEdge;
        }
      }
      const backlight = computeHornedOneFireBacklight(
        ex,
        baseFloorY + 1.35,
        ez,
        fireX,
        fireY,
        fireZ,
        camera.position.x,
        camera.position.y,
        camera.position.z
      );

      if (!backlight.visible) {
        dummy.position.set(0, -100, 0);
        dummy.scale.setScalar(0.0001);
      } else {
        anyVisible = true;
        dummy.position.set(ex, baseFloorY, ez);
        dummy.rotation.set(
          Math.sin(steppedTime * 1.9 + cfg.phase) * 0.04,
          Math.atan2(fireX - ex, fireZ - ez) + cfg.yawOffset,
          Math.cos(steppedTime * 1.5 + cfg.phase) * 0.03
        );
        dummy.scale.setScalar(cfg.scale * (0.88 + backlight.silhouetteFactor * 0.16));
      }
      dummy.updateMatrix();
      bodyMesh.setMatrixAt(i, dummy.matrix);
      hornMesh.setMatrixAt(i, dummy.matrix);
    }

    bodyMesh.visible = anyVisible;
    hornMesh.visible = anyVisible;
    if (anyVisible) {
      bodyMesh.instanceMatrix.needsUpdate = true;
      hornMesh.instanceMatrix.needsUpdate = true;
    }
  });

  if (!assets.bodyGeo || !assets.hornGeo) return null;

  return (
    <group>
      <instancedMesh
        ref={bodyMeshRef}
        args={[assets.bodyGeo, assets.bodyMat, HORNED_ONE_MAX_INSTANCES]}
        frustumCulled={false}
        raycast={NO_RAYCAST}
        visible={false}
      />
      <instancedMesh
        ref={hornMeshRef}
        args={[assets.hornGeo, assets.hornMat, HORNED_ONE_MAX_INSTANCES]}
        frustumCulled={false}
        raycast={NO_RAYCAST}
        visible={false}
      />
    </group>
  );
}

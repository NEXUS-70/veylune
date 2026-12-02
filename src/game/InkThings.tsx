import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { INK_THING_TENDRIL_COUNT } from '../lib/floorCreatures';
import { useVeyluneStore } from '../store/useVeyluneStore';

const NO_RAYCAST = () => {};

/** Liquid ink tendrils rising cleanly from wet-ink shelf or rewritten volumes. */
export function InkThings() {
  const activeInk = useVeyluneStore((s) => s.activeInkThing);
  const stepInkThing = useVeyluneStore((s) => s.stepInkThing);

  const tendrilMeshRef = useRef<THREE.InstancedMesh>(null);
  const poolMeshRef = useRef<THREE.Mesh>(null);
  const dummyRef = useRef(new THREE.Object3D());

  const assets = useMemo(() => {
    const tendrilGeo = new THREE.CylinderGeometry(0.018, 0.068, 0.92, 6, 3);
    tendrilGeo.translate(0, 0.46, 0);
    const poolGeo = new THREE.CircleGeometry(0.46, 14);
    poolGeo.rotateX(-Math.PI / 2);
    const inkMat = new THREE.MeshStandardMaterial({
      color: '#060509',
      roughness: 0.14,
      metalness: 0.58,
      emissive: '#171026',
      emissiveIntensity: 0.42,
      transparent: true,
      opacity: 0.92,
    });
    return { tendrilGeo, poolGeo, inkMat };
  }, []);

  useEffect(() => {
    return () => {
      assets.tendrilGeo.dispose();
      assets.poolGeo.dispose();
      assets.inkMat.dispose();
    };
  }, [assets]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const state = useVeyluneStore.getState();
    const ink = state.activeInkThing;
    const mesh = tendrilMeshRef.current;
    const pool = poolMeshRef.current;

    if (!ink || !mesh || !pool) {
      if (mesh) mesh.visible = false;
      if (pool) pool.visible = false;
      return;
    }

    if (!state.openBook) {
      stepInkThing(dt);
    }

    const latest = useVeyluneStore.getState().activeInkThing;
    if (!latest) {
      mesh.visible = false;
      pool.visible = false;
      return;
    }

    const p = Math.min(1, latest.ageSec / Math.max(0.1, latest.durationSec));
    const rise = Math.sin(Math.min(1, p * 2.4) * (Math.PI / 2)) * (1 - Math.max(0, (p - 0.72) / 0.28));
    const steppedT = Math.floor(latest.ageSec * 10) / 10;

    assets.inkMat.opacity = Math.max(0.05, Math.min(0.94, rise * 1.15));
    pool.position.set(latest.x, latest.y - 0.12, latest.z);
    pool.scale.setScalar(0.35 + rise * 0.95);
    pool.visible = true;

    const dummy = dummyRef.current;
    for (let i = 0; i < INK_THING_TENDRIL_COUNT; i++) {
      const ang = (i / INK_THING_TENDRIL_COUNT) * Math.PI * 2 + latest.seed * 6.28;
      const rad = 0.08 + ((i % 3) * 0.09 + 0.04) * rise;
      const curlX = Math.sin(steppedT * 3.1 + i * 1.3) * 0.42;
      const curlZ = Math.cos(steppedT * 2.7 + i * 1.7) * 0.42;
      const hScale = (0.48 + (i % 4) * 0.22) * rise;
      dummy.position.set(
        latest.x + Math.cos(ang) * rad,
        latest.y - 0.12,
        latest.z + Math.sin(ang) * rad
      );
      dummy.rotation.set(curlX, ang, curlZ);
      dummy.scale.set(0.7 + rise * 0.5, Math.max(0.02, hScale), 0.7 + rise * 0.5);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }

    mesh.visible = true;
    mesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <group visible={Boolean(activeInk)}>
      <mesh
        ref={poolMeshRef}
        geometry={assets.poolGeo}
        material={assets.inkMat}
        raycast={NO_RAYCAST}
        visible={false}
      />
      <instancedMesh
        ref={tendrilMeshRef}
        args={[assets.tendrilGeo, assets.inkMat, INK_THING_TENDRIL_COUNT]}
        frustumCulled={false}
        raycast={NO_RAYCAST}
        visible={false}
      />
    </group>
  );
}

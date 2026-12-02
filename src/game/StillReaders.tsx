import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { GeoCollector, normalizeForMerge } from './geometryUtils';
import {
  STILL_READER_LOOK_DOT_THRESHOLD,
  getStandingClusterOffsets,
  getStillReaderPose,
  isPlayerLookingAtTarget,
  resolveStillReaderArchivistCalm,
} from '../lib/stillReaders';
import { useVeyluneStore } from '../store/useVeyluneStore';

export const MAX_STILL_READER_INSTANCES = 3;
const HANGING_SWAY_ANGLES = [-0.09, -0.04, 0.03, 0.09, 0.05, -0.05] as const;

interface StillReaderGeometries {
  torso: THREE.BufferGeometry;
  head: THREE.BufferGeometry;
  upperArm: THREE.BufferGeometry;
  forearm: THREE.BufferGeometry;
  leg: THREE.BufferGeometry;
  halo: THREE.PlaneGeometry;
  chain: THREE.BufferGeometry;
}

function createStillReaderGeometries(): StillReaderGeometries {
  // Torso + elongated neck + narrow hunched shoulders merged into 1 geometry
  const torsoCol = new GeoCollector();
  const pelvis = normalizeForMerge(new THREE.CylinderGeometry(0.11, 0.14, 0.28, 7));
  const waist = normalizeForMerge(new THREE.CylinderGeometry(0.15, 0.1, 0.44, 7));
  const chest = normalizeForMerge(new THREE.CylinderGeometry(0.2, 0.15, 0.38, 7));
  const neck = normalizeForMerge(new THREE.CylinderGeometry(0.042, 0.058, 0.24, 6));

  torsoCol.addTRS(pelvis, 0, 1.12, 0);
  torsoCol.addTRS(waist, 0, 1.46, 0.02, 0.06, 0, 0);
  torsoCol.addTRS(chest, 0, 1.82, 0.05, 0.12, 0, 0);
  torsoCol.addTRS(neck, 0, 2.08, 0.09, 0.18, 0, 0);
  for (const g of [pelvis, waist, chest, neck]) g.dispose();

  // Unnaturally small elongated mannequin head (origin at base of skull)
  const headGeo = new THREE.SphereGeometry(0.125, 9, 8);
  headGeo.scale(0.84, 1.24, 0.92);
  headGeo.translate(0, 0.14, 0);

  // Elongated thin upper arm (origin at shoulder joint, hanging downward)
  const upperArmGeo = new THREE.CylinderGeometry(0.036, 0.028, 0.56, 6);
  upperArmGeo.translate(0, -0.28, 0);

  // Elongated crooked forearm + claw-like tapered hand (origin at elbow joint)
  const forearmCol = new GeoCollector();
  const lower = normalizeForMerge(new THREE.CylinderGeometry(0.027, 0.019, 0.54, 6));
  const hand = normalizeForMerge(new THREE.ConeGeometry(0.028, 0.18, 5));
  forearmCol.addTRS(lower, 0, -0.27, 0);
  forearmCol.addTRS(hand, 0, -0.61, 0.02, Math.PI + 0.18, 0, 0);
  lower.dispose();
  hand.dispose();

  // Elongated crooked leg (origin at hip joint)
  const legCol = new GeoCollector();
  const thigh = normalizeForMerge(new THREE.CylinderGeometry(0.062, 0.044, 0.58, 6));
  const shin = normalizeForMerge(new THREE.CylinderGeometry(0.042, 0.028, 0.62, 6));
  legCol.addTRS(thigh, 0, -0.28, 0.02, -0.08, 0, 0);
  legCol.addTRS(shin, 0, -0.82, -0.02, 0.12, 0, 0);
  thigh.dispose();
  shin.dispose();

  const haloGeo = new THREE.PlaneGeometry(1.45, 2.75);

  // Unit-height segmented iron chain (y = 0..1) for Hanging Still Readers
  const chainCol = new GeoCollector();
  const linkGeo = normalizeForMerge(new THREE.BoxGeometry(0.052, 0.14, 0.026));
  const linkCount = 8;
  for (let i = 0; i < linkCount; i++) {
    const ly = (i + 0.5) / linkCount;
    chainCol.addTRS(linkGeo, 0, ly, 0, 0, i % 2 === 0 ? 0 : Math.PI * 0.5, 0);
  }
  linkGeo.dispose();

  return {
    torso: torsoCol.build() ?? new THREE.BoxGeometry(0.3, 1, 0.2),
    head: headGeo,
    upperArm: upperArmGeo,
    forearm: forearmCol.build() ?? new THREE.BoxGeometry(0.05, 0.55, 0.05),
    leg: legCol.build() ?? new THREE.BoxGeometry(0.08, 1.15, 0.08),
    halo: haloGeo,
    chain: chainCol.build() ?? new THREE.BoxGeometry(0.04, 1, 0.04),
  };
}

function createStillReaderRimMaterial(
  baseHex: string,
  emissiveHex: string,
  rimBoost: number
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: baseHex,
    roughness: 0.86,
    metalness: 0.06,
    emissive: emissiveHex,
    emissiveIntensity: 0.28,
  });

  mat.customProgramCacheKey = () => `still-reader-rim-v1-${rimBoost.toFixed(2)}`;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uRimBoost = { value: rimBoost };
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform float uRimBoost;'
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        float srRim = 1.0 - max(dot(normalize(normal), normalize(vViewPosition)), 0.0);
        float srFresnel = pow(clamp(srRim, 0.0, 1.0), 2.15);
        float srHalo = smoothstep(0.4, 0.96, srRim);
        totalEmissiveRadiance += vec3(0.46, 0.66, 0.86) * srFresnel * uRimBoost
          + vec3(0.76, 0.75, 0.72) * srHalo * (0.24 * uRimBoost);`
      );
  };

  return mat;
}

function createBacklitHaloMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: new THREE.Color('#6f95b8') },
      uIntensity: { value: 0.34 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uIntensity;
      varying vec2 vUv;
      void main() {
        vec2 p = (vUv - vec2(0.5, 0.48)) * vec2(2.0, 1.85);
        float r2 = dot(p, p);
        float glow = exp(-r2 * 3.4) * smoothstep(1.0, 0.15, length(p));
        gl_FragColor = vec4(uColor * uIntensity, glow * uIntensity);
      }
    `,
  });
}

/**
 * Renders Tier 3 Still Readers (Standing, Seated, Hanging variants): gaunt wrong-proportion silhouettes
 * with custom Fresnel rim/backlit glow shader, 8-12 fps stop-motion pose stepping,
 * Archivist's Ward calm/fade on Hanging, and zero dynamic Three.js PointLights.
 */
export function StillReaders() {
  const { camera } = useThree();

  const groupRef = useRef<THREE.Group>(null);
  const torsoRef = useRef<THREE.InstancedMesh>(null);
  const headRef = useRef<THREE.InstancedMesh>(null);
  const leftUpperArmRef = useRef<THREE.InstancedMesh>(null);
  const leftForearmRef = useRef<THREE.InstancedMesh>(null);
  const rightUpperArmRef = useRef<THREE.InstancedMesh>(null);
  const rightForearmRef = useRef<THREE.InstancedMesh>(null);
  const leftLegRef = useRef<THREE.InstancedMesh>(null);
  const rightLegRef = useRef<THREE.InstancedMesh>(null);
  const haloRef = useRef<THREE.InstancedMesh>(null);
  const chainRef = useRef<THREE.InstancedMesh>(null);

  const geos = useMemo(() => createStillReaderGeometries(), []);
  const bodyMat = useMemo(() => createStillReaderRimMaterial('#1b1d24', '#1f2936', 1.0), []);
  const headMat = useMemo(() => createStillReaderRimMaterial('#2d3039', '#313d4d', 1.25), []);
  const haloMat = useMemo(() => createBacklitHaloMaterial(), []);

  // Zero-alloc scratch transforms for useFrame
  const tmpForward = useRef(new THREE.Vector3());
  const tmpRootMat = useRef(new THREE.Matrix4());
  const tmpTorsoMat = useRef(new THREE.Matrix4());
  const tmpLocalMat = useRef(new THREE.Matrix4());
  const tmpChildMat = useRef(new THREE.Matrix4());
  const tmpElbowMat = useRef(new THREE.Matrix4());
  const tmpPos = useRef(new THREE.Vector3());
  const tmpQuat = useRef(new THREE.Quaternion());
  const tmpEuler = useRef(new THREE.Euler());
  const tmpScale = useRef(new THREE.Vector3(1, 1, 1));
  const lastRenderedKeyRef = useRef('');
  const wasFadedRef = useRef(false);

  useEffect(() => {
    return () => {
      geos.torso.dispose();
      geos.head.dispose();
      geos.upperArm.dispose();
      geos.forearm.dispose();
      geos.leg.dispose();
      geos.halo.dispose();
      geos.chain.dispose();
      bodyMat.dispose();
      headMat.dispose();
      haloMat.dispose();
    };
  }, [geos, bodyMat, headMat, haloMat]);

  useFrame(() => {
    const state = useVeyluneStore.getState();
    const active = state.activeStillReader;
    const root = groupRef.current;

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
      if (root) root.visible = false;
      lastRenderedKeyRef.current = '';
      if (wasFadedRef.current) {
        wasFadedRef.current = false;
        bodyMat.transparent = false;
        bodyMat.opacity = 1;
        bodyMat.emissiveIntensity = 0.28;
        bodyMat.needsUpdate = true;
        headMat.transparent = false;
        headMat.opacity = 1;
        headMat.emissiveIntensity = 0.28;
        headMat.needsUpdate = true;
      }
      return;
    }

    if (root) root.visible = true;

    camera.getWorldDirection(tmpForward.current);
    tmpForward.current.y = 0;
    const lookingNow = isPlayerLookingAtTarget(
      camera.position.x,
      camera.position.z,
      tmpForward.current.x,
      tmpForward.current.z,
      active.x,
      active.z,
      STILL_READER_LOOK_DOT_THRESHOLD,
      true
    );

    const calm = resolveStillReaderArchivistCalm(active, state.wards);
    const calmLevel =
      active.variant === 'hanging'
        ? calm.calmed
          ? Math.max(active.calmProgress ?? 0, 0.35)
          : (active.calmProgress ?? 0)
        : 0;
    const shouldFade = calmLevel > 0.01;
    if (shouldFade !== wasFadedRef.current) {
      wasFadedRef.current = shouldFade;
      bodyMat.transparent = shouldFade;
      headMat.transparent = shouldFade;
      bodyMat.needsUpdate = true;
      headMat.needsUpdate = true;
    }
    const opacityScale = shouldFade ? Math.max(0.24, 1 - 0.72 * calmLevel) : 1;
    bodyMat.opacity = opacityScale;
    headMat.opacity = opacityScale;
    bodyMat.emissiveIntensity = 0.28 * opacityScale;
    headMat.emissiveIntensity = 0.28 * opacityScale;

    const freezeGlow = lookingNow || active.frozen ? 0.44 : 0.3;
    haloMat.uniforms.uIntensity.value =
      freezeGlow * (shouldFade ? Math.max(0.12, 1 - 0.85 * calmLevel) : 1);

    if (lookingNow && lastRenderedKeyRef.current !== '') return;

    // Avoid rebuilding instance matrices when frozen in the exact same pose and position
    const renderKey = `${active.id}:${active.variant}:${active.poseIndex}:${active.x.toFixed(3)}:${active.y.toFixed(2)}:${active.z.toFixed(3)}:${active.groupSize}:${(active.headYaw ?? 0).toFixed(3)}:${calmLevel.toFixed(2)}`;
    if (renderKey === lastRenderedKeyRef.current) return;
    lastRenderedKeyRef.current = renderKey;

    const toPlayerYaw = Math.atan2(
      camera.position.x - active.x,
      camera.position.z - active.z
    );
    const rightX = Math.cos(toPlayerYaw);
    const rightZ = -Math.sin(toPlayerYaw);
    const backX = -Math.sin(toPlayerYaw);
    const backZ = -Math.cos(toPlayerYaw);

    const isStanding = active.variant === 'standing';
    const members = isStanding ? getStandingClusterOffsets(active.groupSize, active.seed) : null;
    const count = members ? members.length : 1;

    const meshes = [
      torsoRef.current,
      headRef.current,
      leftUpperArmRef.current,
      leftForearmRef.current,
      rightUpperArmRef.current,
      rightForearmRef.current,
      leftLegRef.current,
      rightLegRef.current,
      haloRef.current,
    ];

    let chainCount = 0;

    for (let i = 0; i < count; i++) {
      const m = members ? members[i] : null;
      const poseIdx = m ? active.poseIndex + m.poseOffset : active.poseIndex;
      const pose = getStillReaderPose(active.variant, poseIdx);

      const figX = m ? active.x + rightX * m.localRight + backX * m.localBack : active.x;
      const figZ = m ? active.z + rightZ * m.localRight + backZ * m.localBack : active.z;
      const figYaw = isStanding
        ? Math.atan2(camera.position.x - figX, camera.position.z - figZ)
        : (active.bodyYaw ?? toPlayerYaw);
      const figScale = m ? m.heightScale : 1;

      const swayScale = active.variant === 'hanging' ? Math.max(0.08, 1 - 0.9 * calmLevel) : 1;
      const swayRoll =
        active.variant === 'hanging'
          ? HANGING_SWAY_ANGLES[((poseIdx % HANGING_SWAY_ANGLES.length) + HANGING_SWAY_ANGLES.length) % HANGING_SWAY_ANGLES.length] *
            swayScale
          : 0;
      const swayPitch =
        active.variant === 'hanging'
          ? HANGING_SWAY_ANGLES[(((poseIdx + 2) % HANGING_SWAY_ANGLES.length) + HANGING_SWAY_ANGLES.length) % HANGING_SWAY_ANGLES.length] *
            0.65 *
            swayScale
          : 0;

      const baseRootY =
        active.variant === 'seated'
          ? active.y - 0.46 + pose.bobY
          : active.y + pose.bobY * swayScale;

      // Root transform for this Still Reader silhouette
      tmpPos.current.set(figX, baseRootY, figZ);
      tmpEuler.current.set(swayPitch, figYaw, swayRoll);
      tmpQuat.current.setFromEuler(tmpEuler.current);
      tmpScale.current.set(figScale, figScale, figScale);
      tmpRootMat.current.compose(tmpPos.current, tmpQuat.current, tmpScale.current);

      // Torso (with hunched forward lean and uneven tilt)
      tmpPos.current.set(0, 0, 0);
      tmpEuler.current.set(pose.torsoPitch, pose.torsoYaw, pose.torsoRoll);
      tmpQuat.current.setFromEuler(tmpEuler.current);
      tmpScale.current.set(1, 1, 1);
      tmpLocalMat.current.compose(tmpPos.current, tmpQuat.current, tmpScale.current);
      tmpTorsoMat.current.multiplyMatrices(tmpRootMat.current, tmpLocalMat.current);
      torsoRef.current?.setMatrixAt(i, tmpTorsoMat.current);

      // Small unnaturally tilted head atop elongated neck (Seated snaps headYaw toward player while unseen)
      const extraHeadYaw = active.variant === 'seated' ? (active.headYaw ?? 0) : 0;
      tmpPos.current.set(0, 2.18, 0.11);
      tmpEuler.current.set(pose.headPitch, pose.headYaw + extraHeadYaw, pose.headRoll);
      tmpQuat.current.setFromEuler(tmpEuler.current);
      tmpLocalMat.current.compose(tmpPos.current, tmpQuat.current, tmpScale.current);
      tmpChildMat.current.multiplyMatrices(tmpTorsoMat.current, tmpLocalMat.current);
      headRef.current?.setMatrixAt(i, tmpChildMat.current);

      // Left upper arm + crooked forearm
      tmpPos.current.set(-0.22, 1.94, 0.05);
      tmpEuler.current.set(pose.leftShoulderPitch, 0, pose.leftShoulderRoll);
      tmpQuat.current.setFromEuler(tmpEuler.current);
      tmpLocalMat.current.compose(tmpPos.current, tmpQuat.current, tmpScale.current);
      tmpChildMat.current.multiplyMatrices(tmpTorsoMat.current, tmpLocalMat.current);
      leftUpperArmRef.current?.setMatrixAt(i, tmpChildMat.current);

      tmpPos.current.set(0, -0.54, 0);
      tmpEuler.current.set(pose.leftElbowPitch, 0, -0.14);
      tmpQuat.current.setFromEuler(tmpEuler.current);
      tmpLocalMat.current.compose(tmpPos.current, tmpQuat.current, tmpScale.current);
      tmpElbowMat.current.multiplyMatrices(tmpChildMat.current, tmpLocalMat.current);
      leftForearmRef.current?.setMatrixAt(i, tmpElbowMat.current);

      // Right upper arm + crooked forearm
      tmpPos.current.set(0.22, 1.94, 0.05);
      tmpEuler.current.set(pose.rightShoulderPitch, 0, pose.rightShoulderRoll);
      tmpQuat.current.setFromEuler(tmpEuler.current);
      tmpLocalMat.current.compose(tmpPos.current, tmpQuat.current, tmpScale.current);
      tmpChildMat.current.multiplyMatrices(tmpTorsoMat.current, tmpLocalMat.current);
      rightUpperArmRef.current?.setMatrixAt(i, tmpChildMat.current);

      tmpPos.current.set(0, -0.54, 0);
      tmpEuler.current.set(pose.rightElbowPitch, 0, 0.14);
      tmpQuat.current.setFromEuler(tmpEuler.current);
      tmpLocalMat.current.compose(tmpPos.current, tmpQuat.current, tmpScale.current);
      tmpElbowMat.current.multiplyMatrices(tmpChildMat.current, tmpLocalMat.current);
      rightForearmRef.current?.setMatrixAt(i, tmpElbowMat.current);

      // Left & right elongated legs
      tmpPos.current.set(-0.11, 1.1, 0);
      tmpEuler.current.set(pose.leftHipPitch, 0, -0.05);
      tmpQuat.current.setFromEuler(tmpEuler.current);
      tmpLocalMat.current.compose(tmpPos.current, tmpQuat.current, tmpScale.current);
      tmpChildMat.current.multiplyMatrices(tmpRootMat.current, tmpLocalMat.current);
      leftLegRef.current?.setMatrixAt(i, tmpChildMat.current);

      tmpPos.current.set(0.11, 1.1, 0);
      tmpEuler.current.set(pose.rightHipPitch, 0, 0.05);
      tmpQuat.current.setFromEuler(tmpEuler.current);
      tmpLocalMat.current.compose(tmpPos.current, tmpQuat.current, tmpScale.current);
      tmpChildMat.current.multiplyMatrices(tmpRootMat.current, tmpLocalMat.current);
      rightLegRef.current?.setMatrixAt(i, tmpChildMat.current);

      // Soft cold backlit halo quad oriented toward the player behind the silhouette
      tmpPos.current.set(figX - Math.sin(toPlayerYaw) * 0.26, baseRootY + 1.32, figZ - Math.cos(toPlayerYaw) * 0.26);
      tmpEuler.current.set(0, toPlayerYaw, 0);
      tmpQuat.current.setFromEuler(tmpEuler.current);
      tmpScale.current.set(figScale, figScale, figScale);
      tmpChildMat.current.compose(tmpPos.current, tmpQuat.current, tmpScale.current);
      haloRef.current?.setMatrixAt(i, tmpChildMat.current);

      // Iron ceiling chain for Hanging variant
      if (active.variant === 'hanging' && chainRef.current) {
        const anchorWorldY = baseRootY + 2.08;
        const ceilY = active.ceilingY || anchorWorldY + 4.5;
        const chainLen = Math.max(0.5, ceilY - anchorWorldY);
        tmpPos.current.set(figX, anchorWorldY, figZ);
        tmpEuler.current.set(swayPitch * 0.35, figYaw, swayRoll * 0.35);
        tmpQuat.current.setFromEuler(tmpEuler.current);
        tmpScale.current.set(1, chainLen, 1);
        tmpChildMat.current.compose(tmpPos.current, tmpQuat.current, tmpScale.current);
        chainRef.current.setMatrixAt(chainCount, tmpChildMat.current);
        chainCount += 1;
      }
    }

    for (let j = 0; j < meshes.length; j++) {
      const mesh = meshes[j];
      if (!mesh) continue;
      mesh.count = count;
      mesh.instanceMatrix.needsUpdate = true;
    }
    if (chainRef.current) {
      chainRef.current.count = chainCount;
      chainRef.current.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group ref={groupRef} visible={false}>
      <instancedMesh
        ref={torsoRef}
        args={[geos.torso, bodyMat, MAX_STILL_READER_INSTANCES]}
        count={0}
        frustumCulled={false}
      />
      <instancedMesh
        ref={headRef}
        args={[geos.head, headMat, MAX_STILL_READER_INSTANCES]}
        count={0}
        frustumCulled={false}
      />
      <instancedMesh
        ref={leftUpperArmRef}
        args={[geos.upperArm, bodyMat, MAX_STILL_READER_INSTANCES]}
        count={0}
        frustumCulled={false}
      />
      <instancedMesh
        ref={leftForearmRef}
        args={[geos.forearm, bodyMat, MAX_STILL_READER_INSTANCES]}
        count={0}
        frustumCulled={false}
      />
      <instancedMesh
        ref={rightUpperArmRef}
        args={[geos.upperArm, bodyMat, MAX_STILL_READER_INSTANCES]}
        count={0}
        frustumCulled={false}
      />
      <instancedMesh
        ref={rightForearmRef}
        args={[geos.forearm, bodyMat, MAX_STILL_READER_INSTANCES]}
        count={0}
        frustumCulled={false}
      />
      <instancedMesh
        ref={leftLegRef}
        args={[geos.leg, bodyMat, MAX_STILL_READER_INSTANCES]}
        count={0}
        frustumCulled={false}
      />
      <instancedMesh
        ref={rightLegRef}
        args={[geos.leg, bodyMat, MAX_STILL_READER_INSTANCES]}
        count={0}
        frustumCulled={false}
      />
      <instancedMesh
        ref={haloRef}
        args={[geos.halo, haloMat, MAX_STILL_READER_INSTANCES]}
        count={0}
        frustumCulled={false}
      />
      <instancedMesh
        ref={chainRef}
        args={[geos.chain, bodyMat, MAX_STILL_READER_INSTANCES]}
        count={0}
        frustumCulled={false}
      />
    </group>
  );
}

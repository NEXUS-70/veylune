import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import {
  createHandFlameMaterial,
  getSharedFlameGeometry,
  sampleCandleFlicker,
} from './FlameShader';
import { GeoCollector, normalizeForMerge } from './geometryUtils';
import { getDreamTextures } from './textures';
import { useVeyluneStore } from '../store/useVeyluneStore';

function buildChainLinks(
  start: THREE.Vector3,
  end: THREE.Vector3,
  sag: number,
  outward: THREE.Vector3,
  count: number
): Array<{ pos: [number, number, number]; rot: [number, number, number] }> {
  const links: Array<{ pos: [number, number, number]; rot: [number, number, number] }> = [];
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count;
    const p = new THREE.Vector3().lerpVectors(start, end, t);
    const arch = Math.sin(t * Math.PI);
    p.y -= arch * sag;
    p.addScaledVector(outward, arch);

    const tNext = Math.min(1, t + 0.05);
    const pNext = new THREE.Vector3().lerpVectors(start, end, tNext);
    const archNext = Math.sin(tNext * Math.PI);
    pNext.y -= archNext * sag;
    pNext.addScaledVector(outward, archNext);

    const dir = pNext.sub(p).normalize();
    const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    const euler = new THREE.Euler().setFromQuaternion(quat);
    links.push({
      pos: [p.x, p.y, p.z],
      rot: [euler.x, euler.y + (i % 2 === 0 ? 0 : Math.PI / 2), euler.z],
    });
  }
  return links;
}

export function HandCandle() {
  const { camera } = useThree();
  const rootRef = useRef<THREE.Group>(null);
  const armRef = useRef<THREE.Group>(null);
  const pendulumRef = useRef<THREE.Group>(null);
  const flameMainRef = useRef<THREE.Mesh>(null);
  const flameSubRef = useRef<THREE.Mesh>(null);
  const sparksRef = useRef<THREE.InstancedMesh>(null);
  const coalGlowMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const lightRef = useRef<THREE.PointLight>(null);
  const tmpSparkObj = useRef(new THREE.Object3D());

  const litProgress = useRef(1);
  const crouchProgress = useRef(0);
  const smoothSpeed = useRef(0);
  const smoothForward = useRef(0);
  const smoothSide = useRef(0);
  const smoothYawVel = useRef(0);
  const stridePhase = useRef(0);

  // Silky smooth spring pendulum (zero jitter)
  const swingX = useRef(0);
  const swingZ = useRef(0);
  const velSwingX = useRef(0);
  const velSwingZ = useRef(0);

  const prevCamPos = useRef(new THREE.Vector3());
  const prevYaw = useRef(0);
  const tmpEuler = useRef(new THREE.Euler(0, 0, 0, 'YXZ'));
  const tmpForward = useRef(new THREE.Vector3());
  const tmpRight = useRef(new THREE.Vector3());
  const tmpDelta = useRef(new THREE.Vector3());
  const glyphsRef = useRef<THREE.InstancedMesh>(null);
  const lastPulseCountRef = useRef(0);
  const pulseTimerRef = useRef(0);

  const textures = useMemo(() => getDreamTextures(), []);
  const flameGeo = useMemo(() => getSharedFlameGeometry(), []);
  const flameMat = useMemo(() => createHandFlameMaterial(), []);

  const ironMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        map: textures.rustIron,
        color: '#201e26',
        metalness: 0.74,
        roughness: 0.54,
      }),
    [textures]
  );

  const antiqueGoldMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#9c803c',
        metalness: 0.68,
        roughness: 0.4,
      }),
    []
  );

  const charredCoalMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#120d0c',
        roughness: 0.92,
      }),
    []
  );

  const geometryData = useMemo(() => {
    const sides = 6;
    const cageRadius = 0.068;
    const pillars: Array<{ x: number; z: number }> = [];
    const topSpikes: Array<{ pos: [number, number, number]; rot: [number, number, number] }> = [];
    const botUpSpikes: Array<{ pos: [number, number, number]; rot: [number, number, number] }> = [];
    const botDownSpikes: Array<{ pos: [number, number, number]; rot: [number, number, number] }> = [];

    for (let i = 0; i < sides; i++) {
      const angle = (i / sides) * Math.PI * 2 + Math.PI / 6;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      pillars.push({ x: cos * cageRadius, z: sin * cageRadius });

      topSpikes.push({
        pos: [cos * 0.078, -0.042, sin * 0.078],
        rot: [sin * 0.34, -angle, -cos * 0.34],
      });
      botUpSpikes.push({
        pos: [cos * 0.08, -0.25, sin * 0.08],
        rot: [sin * 0.28, -angle, -cos * 0.28],
      });
      botDownSpikes.push({
        pos: [cos * 0.076, -0.305, sin * 0.076],
        rot: [Math.PI - sin * 0.26, -angle, cos * 0.26],
      });
    }

    // 7 thinner horizontal cage bars so the glowing coals & fire shine unmistakably through
    const barHeights: number[] = [];
    for (let i = 0; i < 7; i++) {
      barHeights.push(-0.085 - i * 0.025);
    }

    // Glowing coal bed chunks sitting inside the bottom of the cage
    const coals: Array<{ pos: [number, number, number]; scale: number; hot: boolean }> = [
      { pos: [0, -0.238, 0], scale: 0.026, hot: true },
      { pos: [0.022, -0.242, 0.012], scale: 0.02, hot: true },
      { pos: [-0.021, -0.241, 0.014], scale: 0.021, hot: true },
      { pos: [0.008, -0.242, -0.022], scale: 0.022, hot: true },
      { pos: [-0.018, -0.243, -0.016], scale: 0.019, hot: false },
      { pos: [0.028, -0.245, -0.01], scale: 0.018, hot: false },
      { pos: [-0.03, -0.246, 0.0], scale: 0.017, hot: false },
      { pos: [0, -0.244, 0.028], scale: 0.018, hot: false },
    ];

    const leftSideChain = buildChainLinks(
      new THREE.Vector3(-0.082, -0.065, 0),
      new THREE.Vector3(-0.082, -0.275, 0),
      0.01,
      new THREE.Vector3(-0.036, 0, 0),
      10
    );
    const rightSideChain = buildChainLinks(
      new THREE.Vector3(0.082, -0.065, 0),
      new THREE.Vector3(0.082, -0.275, 0),
      0.01,
      new THREE.Vector3(0.036, 0, 0),
      10
    );
    const bottomChainA = buildChainLinks(
      new THREE.Vector3(-0.07, -0.295, 0.03),
      new THREE.Vector3(0.07, -0.295, 0.03),
      0.035,
      new THREE.Vector3(0, 0, 0.025),
      8
    );
    const bottomChainB = buildChainLinks(
      new THREE.Vector3(-0.07, -0.295, -0.03),
      new THREE.Vector3(0.07, -0.295, -0.03),
      0.035,
      new THREE.Vector3(0, 0, -0.025),
      8
    );

    const chains = [...leftSideChain, ...rightSideChain, ...bottomChainA, ...bottomChainB];

    const ironCollector = new GeoCollector();
    const goldCollector = new GeoCollector();
    const charredCollector = new GeoCollector();
    const hotCollector = new GeoCollector();

    const gRing = normalizeForMerge(new THREE.TorusGeometry(0.015, 0.0032, 8, 16));
    const gCapConn = normalizeForMerge(new THREE.CylinderGeometry(0.01, 0.014, 0.014, 8));
    const gCapDome = normalizeForMerge(new THREE.CylinderGeometry(0.046, 0.082, 0.038, 6));
    const gCapCollar = normalizeForMerge(new THREE.CylinderGeometry(0.086, 0.086, 0.016, 6));
    const gPillar = normalizeForMerge(new THREE.BoxGeometry(0.012, 0.195, 0.012));
    const gBar = normalizeForMerge(new THREE.TorusGeometry(0.065, 0.0024, 6, 6));
    const gBotIron = normalizeForMerge(new THREE.CylinderGeometry(0.084, 0.084, 0.036, 6));
    const gChainLink = normalizeForMerge(new THREE.TorusGeometry(0.009, 0.0026, 5, 8));
    const gTopSpike = normalizeForMerge(new THREE.ConeGeometry(0.009, 0.038, 5));
    const gBotUpSpike = normalizeForMerge(new THREE.ConeGeometry(0.009, 0.042, 5));
    const gBotDownSpike = normalizeForMerge(new THREE.ConeGeometry(0.0085, 0.04, 5));
    const gCoalUnit = normalizeForMerge(new THREE.DodecahedronGeometry(1, 0));

    goldCollector.addTRS(gRing, 0, 0.012, 0);
    ironCollector.addTRS(gCapConn, 0, -0.006, 0);
    ironCollector.addTRS(gCapDome, 0, -0.032, 0);
    ironCollector.addTRS(gCapCollar, 0, -0.058, 0);
    ironCollector.addTRS(gBotIron, 0, -0.274, 0);

    for (const sp of topSpikes) {
      goldCollector.addTRS(gTopSpike, sp.pos[0], sp.pos[1], sp.pos[2], sp.rot[0], sp.rot[1], sp.rot[2]);
    }
    for (const sp of botUpSpikes) {
      goldCollector.addTRS(gBotUpSpike, sp.pos[0], sp.pos[1], sp.pos[2], sp.rot[0], sp.rot[1], sp.rot[2]);
    }
    for (const sp of botDownSpikes) {
      goldCollector.addTRS(gBotDownSpike, sp.pos[0], sp.pos[1], sp.pos[2], sp.rot[0], sp.rot[1], sp.rot[2]);
    }
    for (const p of pillars) {
      ironCollector.addTRS(gPillar, p.x, -0.162, p.z);
    }
    for (const y of barHeights) {
      ironCollector.addTRS(gBar, 0, y, 0, Math.PI / 2, 0, Math.PI / 6);
    }
    for (const link of chains) {
      ironCollector.addTRS(gChainLink, link.pos[0], link.pos[1], link.pos[2], link.rot[0], link.rot[1], link.rot[2]);
    }
    for (let i = 0; i < coals.length; i++) {
      const c = coals[i];
      const target = c.hot ? hotCollector : charredCollector;
      target.addTRS(gCoalUnit, c.pos[0], c.pos[1], c.pos[2], i * 0.7, i * 1.1, i * 0.4, c.scale, c.scale, c.scale);
    }

    for (const g of [
      gRing,
      gCapConn,
      gCapDome,
      gCapCollar,
      gPillar,
      gBar,
      gBotIron,
      gChainLink,
      gTopSpike,
      gBotUpSpike,
      gBotDownSpike,
      gCoalUnit,
    ]) {
      g.dispose();
    }

    const ironGeo = ironCollector.build();
    const goldGeo = goldCollector.build();
    const charredCoalGeo = charredCollector.build();
    const hotCoalGeo = hotCollector.build();
    const sparkGeo = new THREE.SphereGeometry(1, 5, 5);
    const sparkMat = new THREE.MeshBasicMaterial({ color: '#e8b252', toneMapped: false });
    const glyphGeo = new THREE.OctahedronGeometry(0.006, 0);
    const glyphMat = new THREE.MeshBasicMaterial({
      color: '#e6c57a',
      transparent: true,
      opacity: 0.72,
      toneMapped: false,
    });
    const hotCoalMat = new THREE.MeshStandardMaterial({
      color: '#1f1109',
      emissive: '#d47b1e',
      emissiveIntensity: 1.35,
      roughness: 0.78,
    });

    return {
      ironGeo,
      goldGeo,
      charredCoalGeo,
      hotCoalGeo,
      sparkGeo,
      sparkMat,
      glyphGeo,
      glyphMat,
      hotCoalMat,
    };
  }, []);

  useEffect(() => {
    return () => {
      geometryData.ironGeo?.dispose();
      geometryData.goldGeo?.dispose();
      geometryData.charredCoalGeo?.dispose();
      geometryData.hotCoalGeo?.dispose();
      geometryData.sparkGeo.dispose();
      geometryData.sparkMat.dispose();
      geometryData.glyphGeo.dispose();
      geometryData.glyphMat.dispose();
      geometryData.hotCoalMat.dispose();
    };
  }, [geometryData]);

  useFrame(({ clock }, delta) => {
    const dt = Math.min(delta, 0.04);
    const t = clock.getElapsedTime();
    const storeState = useVeyluneStore.getState();
    const isLit = storeState.candleLit;
    const isCrouching = storeState.isCrouching;

    const targetLit = isLit ? 1 : 0;
    litProgress.current = THREE.MathUtils.lerp(
      litProgress.current,
      targetLit,
      1 - Math.exp(-6.5 * dt)
    );
    crouchProgress.current = THREE.MathUtils.lerp(
      crouchProgress.current,
      isCrouching ? 1 : 0,
      1 - Math.exp(-8.0 * dt)
    );
    const cp = crouchProgress.current;

    // Smoothly filter camera velocity (no raw acceleration derivatives -> ZERO vibration)
    tmpDelta.current.subVectors(camera.position, prevCamPos.current);
    prevCamPos.current.copy(camera.position);

    const safeDt = Math.max(0.008, dt);
    const vx = tmpDelta.current.x / safeDt;
    const vz = tmpDelta.current.z / safeDt;

    camera.getWorldDirection(tmpForward.current);
    tmpForward.current.y = 0;
    if (tmpForward.current.lengthSq() > 0.001) tmpForward.current.normalize();
    tmpRight.current.crossVectors(tmpForward.current, camera.up).normalize();

    const instForward = THREE.MathUtils.clamp(
      vx * tmpForward.current.x + vz * tmpForward.current.z,
      -8,
      8
    );
    const instSide = THREE.MathUtils.clamp(vx * tmpRight.current.x + vz * tmpRight.current.z, -8, 8);
    const instSpeed = Math.min(1, Math.hypot(vx, vz) / 5.2);

    tmpEuler.current.setFromQuaternion(camera.quaternion);
    let dyaw = tmpEuler.current.y - prevYaw.current;
    if (dyaw > Math.PI) dyaw -= Math.PI * 2;
    if (dyaw < -Math.PI) dyaw += Math.PI * 2;
    prevYaw.current = tmpEuler.current.y;
    const instYawVel = THREE.MathUtils.clamp(dyaw / safeDt, -5, 5);

    const smoothFactor = 1 - Math.exp(-6.0 * dt);
    smoothSpeed.current = THREE.MathUtils.lerp(smoothSpeed.current, instSpeed, smoothFactor);
    smoothForward.current = THREE.MathUtils.lerp(smoothForward.current, instForward, smoothFactor);
    smoothSide.current = THREE.MathUtils.lerp(smoothSide.current, instSide, smoothFactor);
    smoothYawVel.current = THREE.MathUtils.lerp(smoothYawVel.current, instYawVel, smoothFactor);

    // Continuous smooth stride counter
    if (smoothSpeed.current > 0.03) {
      stridePhase.current += dt * (4.8 + smoothSpeed.current * 2.6);
    }

    // Silky damped pendulum swing driven ONLY by smooth stride + smooth movement lean
    const strideSwingX = Math.cos(stridePhase.current * 2.0) * 0.055 * smoothSpeed.current;
    const strideSwingZ = Math.sin(stridePhase.current) * 0.095 * smoothSpeed.current;

    const targetTiltX = THREE.MathUtils.clamp(
      smoothForward.current * 0.038 + strideSwingX + Math.sin(t * 1.1) * 0.012,
      -0.36,
      0.36
    );
    const targetTiltZ = THREE.MathUtils.clamp(
      -smoothSide.current * 0.04 + smoothYawVel.current * 0.065 + strideSwingZ,
      -0.42,
      0.42
    );

    const stiffness = 14.0;
    const damping = 5.8;
    velSwingX.current += ((targetTiltX - swingX.current) * stiffness - velSwingX.current * damping) * dt;
    velSwingZ.current += ((targetTiltZ - swingZ.current) * stiffness - velSwingZ.current * damping) * dt;
    swingX.current += velSwingX.current * dt;
    swingZ.current += velSwingZ.current * dt;

    if (rootRef.current) {
      rootRef.current.position.copy(camera.position);
      rootRef.current.quaternion.copy(camera.quaternion);
    }

    if (armRef.current) {
      const loweredY = -0.34 * (1 - litProgress.current);
      // Graceful figure-8 natural arm carry motion while walking; tucked inward when crouching
      const armWalkY = Math.sin(stridePhase.current * 2.0) * 0.014 * smoothSpeed.current;
      const armWalkX = Math.cos(stridePhase.current) * 0.011 * smoothSpeed.current;
      const idleBreathY = Math.sin(t * 1.5) * 0.003;
      armRef.current.position.set(
        0.3 - 0.06 * cp + armWalkX,
        -0.04 + loweredY - 0.075 * cp + armWalkY + idleBreathY,
        -0.52 + 0.06 * cp
      );
      armRef.current.rotation.set(0.14 * cp, 0.22 * cp, 0.08 * cp);
      armRef.current.visible = litProgress.current > 0.02;
    }

    if (pendulumRef.current) {
      const swingScale = 1 - 0.45 * cp;
      pendulumRef.current.rotation.set(
        swingX.current * swingScale,
        0.18,
        swingZ.current * swingScale
      );
    }

    // Lively visible flame inside cage: calm when still or shielded in crouch, zig-zags when walking
    const photoSafe = storeState.photosensitivityMode;
    const walkEnergy = smoothSpeed.current;
    const shieldedMotion = walkEnergy * (1 - 0.75 * cp);
    flameMat.uniforms.uPhotoSafe.value = photoSafe ? 1.0 : 0.0;
    flameMat.uniforms.uTime.value = photoSafe ? 0 : t;
    flameMat.uniforms.uZigZag.value = photoSafe ? 0 : shieldedMotion * 0.9;
    flameMat.uniforms.uLean.value.set(-swingZ.current * 0.55 * (1 - 0.5 * cp), 0);

    const p = litProgress.current;
    const flameScale = p * (1 - 0.22 * cp);
    if (flameMainRef.current) {
      flameMainRef.current.visible = p > 0.04;
      flameMainRef.current.scale.set(0.76 * flameScale, 0.84 * flameScale, 0.76 * flameScale);
    }
    if (flameSubRef.current) {
      flameSubRef.current.visible = p > 0.04;
      flameSubRef.current.scale.set(0.48 * flameScale, 0.54 * flameScale, 0.48 * flameScale);
    }

    // Floating embers rising inside the cage above the hot coal bed
    if (sparksRef.current) {
      const visible = p > 0.15;
      sparksRef.current.visible = visible;
      if (visible) {
        const dummy = tmpSparkObj.current;
        for (let i = 0; i < 6; i++) {
          const cycle = (t * (0.65 + i * 0.14) + i * 0.37) % 1;
          const angle = i * 2.1 + t * 2.2;
          const rad = 0.012 + Math.sin(cycle * Math.PI) * 0.024;
          dummy.position.set(Math.cos(angle) * rad, -0.22 + cycle * 0.14, Math.sin(angle) * rad);
          const s = Math.sin(cycle * Math.PI) * 0.0042 * p;
          dummy.scale.setScalar(Math.max(0.0001, s));
          dummy.updateMatrix();
          sparksRef.current.setMatrixAt(i, dummy.matrix);
        }
        sparksRef.current.instanceMatrix.needsUpdate = true;
      }
    }

    if (storeState.wardPulseCount > lastPulseCountRef.current) {
      lastPulseCountRef.current = storeState.wardPulseCount;
      pulseTimerRef.current = 1.2;
    }
    if (pulseTimerRef.current > 0) {
      pulseTimerRef.current = Math.max(0, pulseTimerRef.current - dt);
    }

    if (glyphsRef.current) {
      let warmCount = 0;
      for (let i = 0; i < storeState.wards.length; i++) {
        const w = storeState.wards[i];
        if (!w.dormant && w.warmthSec > 0 && w.charges > 0) warmCount += 1;
      }
      const showGlyphs = p > 0.15 && warmCount > 0;
      glyphsRef.current.visible = showGlyphs;
      if (showGlyphs) {
        const dummy = tmpSparkObj.current;
        const pulseScale = 1 + Math.sin((pulseTimerRef.current / 1.2) * Math.PI) * 0.55;
        for (let i = 0; i < 3; i++) {
          if (i < warmCount) {
            const angle = t * 1.1 + (i / warmCount) * Math.PI * 2;
            const radius = 0.056 * pulseScale;
            dummy.position.set(
              Math.cos(angle) * radius,
              -0.175 + Math.sin(t * 2.2 + i * 2.1) * 0.01,
              Math.sin(angle) * radius
            );
            dummy.rotation.set(t * 0.9, angle, 0);
            dummy.scale.setScalar(p * pulseScale);
          } else {
            dummy.position.set(0, -10, 0);
            dummy.scale.setScalar(0.0001);
          }
          dummy.updateMatrix();
          glyphsRef.current.setMatrixAt(i, dummy.matrix);
        }
        glyphsRef.current.instanceMatrix.needsUpdate = true;
      }
    }

    const rawFlicker = sampleCandleFlicker(t, 1.3, shieldedMotion, photoSafe);
    const flicker = THREE.MathUtils.lerp(rawFlicker, 1.0, 0.45 * cp);

    // Pulsing hot ember coals glow
    if (coalGlowMatRef.current) {
      coalGlowMatRef.current.emissiveIntensity =
        (photoSafe ? 1.1 : 1.1 + Math.sin(t * 3.4) * 0.25) * p * flicker;
    }

    if (lightRef.current) {
      const intensity = 7.6 * (1 - 0.45 * cp) * p * flicker;
      lightRef.current.intensity = intensity;
      lightRef.current.distance = THREE.MathUtils.lerp(17, 10.5, cp);
      lightRef.current.visible = intensity > 0.01;
    }
  });

  return (
    <group ref={rootRef}>
      <group ref={armRef} position={[0.3, -0.04, -0.52]}>
        <group ref={pendulumRef}>
          {geometryData.ironGeo && <mesh geometry={geometryData.ironGeo} material={ironMat} />}
          {geometryData.goldGeo && <mesh geometry={geometryData.goldGeo} material={antiqueGoldMat} />}
          {geometryData.charredCoalGeo && (
            <mesh geometry={geometryData.charredCoalGeo} material={charredCoalMat} />
          )}
          {geometryData.hotCoalGeo && (
            <mesh geometry={geometryData.hotCoalGeo} material={geometryData.hotCoalMat} />
          )}

          {/* Glowing bed of hot embers inside the cage */}
          <mesh position={[0, -0.252, 0]}>
            <cylinderGeometry args={[0.056, 0.052, 0.012, 10]} />
            <meshStandardMaterial
              ref={coalGlowMatRef}
              color="#261408"
              emissive="#c46b1a"
              emissiveIntensity={1.15}
              roughness={0.8}
            />
          </mesh>

          {/* Dual layered animated flames rising directly from the hot coals */}
          <mesh
            ref={flameMainRef}
            position={[0, -0.232, 0]}
            geometry={flameGeo}
            material={flameMat}
          />
          <mesh
            ref={flameSubRef}
            position={[0.012, -0.236, -0.008]}
            geometry={flameGeo}
            material={flameMat}
          />

          {/* Tiny glowing sparks drifting up off the coals inside the cage */}
          <instancedMesh
            ref={sparksRef}
            args={[geometryData.sparkGeo, geometryData.sparkMat, 6]}
            frustumCulled={false}
          />
          {/* Faint circling glyph motes per active warm ward */}
          <instancedMesh
            ref={glyphsRef}
            args={[geometryData.glyphGeo, geometryData.glyphMat, 3]}
            frustumCulled={false}
            visible={false}
          />

          <mesh position={[0, -0.3, 0]}>
            <cylinderGeometry args={[0.072, 0.044, 0.02, 6]} />
            <meshStandardMaterial color="#3c3940" roughness={0.9} />
          </mesh>

          {/* Unshadowed lantern light (no 6-pass point-light shadows) */}
          <pointLight
            ref={lightRef}
            position={[-0.06, -0.15, 0.04]}
            color="#d4a24e"
            intensity={7.6}
            distance={17}
            decay={2}
          />
        </group>
      </group>
    </group>
  );
}
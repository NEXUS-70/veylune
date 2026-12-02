import { useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import {
  createHandFlameMaterial,
  getSharedFlameGeometry,
  sampleCandleFlicker,
} from './FlameShader';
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
  const sparksRef = useRef<THREE.Group>(null);
  const coalGlowMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const lightRef = useRef<THREE.PointLight>(null);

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

    return {
      pillars,
      topSpikes,
      botUpSpikes,
      botDownSpikes,
      barHeights,
      coals,
      chains: [...leftSideChain, ...rightSideChain, ...bottomChainA, ...bottomChainB],
    };
  }, []);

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
    const walkEnergy = smoothSpeed.current;
    const shieldedMotion = walkEnergy * (1 - 0.75 * cp);
    flameMat.uniforms.uTime.value = t;
    flameMat.uniforms.uZigZag.value = shieldedMotion * 0.9;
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
      sparksRef.current.visible = p > 0.15;
      const children = sparksRef.current.children;
      for (let i = 0; i < children.length; i++) {
        const spark = children[i];
        const cycle = (t * (0.65 + i * 0.14) + i * 0.37) % 1;
        const angle = i * 2.1 + t * 2.2;
        const rad = 0.012 + Math.sin(cycle * Math.PI) * 0.024;
        spark.position.set(Math.cos(angle) * rad, -0.22 + cycle * 0.14, Math.sin(angle) * rad);
        const s = Math.sin(cycle * Math.PI) * 0.0042 * p;
        spark.scale.setScalar(Math.max(0.0001, s));
      }
    }

    const rawFlicker = sampleCandleFlicker(t, 1.3, shieldedMotion);
    const flicker = THREE.MathUtils.lerp(rawFlicker, 1.0, 0.45 * cp);

    // Pulsing hot ember coals glow
    if (coalGlowMatRef.current) {
      coalGlowMatRef.current.emissiveIntensity = (1.1 + Math.sin(t * 3.4) * 0.25) * p * flicker;
    }

    if (lightRef.current) {
      lightRef.current.intensity = 7.6 * (1 - 0.45 * cp) * p * flicker;
      lightRef.current.distance = THREE.MathUtils.lerp(17, 10.5, cp);
    }
  });

  return (
    <group ref={rootRef}>
      <group ref={armRef} position={[0.3, -0.04, -0.52]}>
        <group ref={pendulumRef}>
          {/* Top gold hanging ring */}
          <mesh position={[0, 0.012, 0]} material={antiqueGoldMat}>
            <torusGeometry args={[0.015, 0.0032, 8, 16]} />
          </mesh>
          <mesh position={[0, -0.006, 0]} material={ironMat}>
            <cylinderGeometry args={[0.01, 0.014, 0.014, 8]} />
          </mesh>

          {/* Domed hexagonal black iron cap */}
          <mesh position={[0, -0.032, 0]} material={ironMat}>
            <cylinderGeometry args={[0.046, 0.082, 0.038, 6]} />
          </mesh>
          <mesh position={[0, -0.058, 0]} material={ironMat}>
            <cylinderGeometry args={[0.086, 0.086, 0.016, 6]} />
          </mesh>

          {/* Top curved gold horn spikes */}
          {geometryData.topSpikes.map((sp, i) => (
            <mesh key={`ts_${i}`} position={sp.pos} rotation={sp.rot} material={antiqueGoldMat}>
              <coneGeometry args={[0.009, 0.038, 5]} />
            </mesh>
          ))}

          {/* 6 vertical matte-black iron cage columns */}
          {geometryData.pillars.map((p, i) => (
            <mesh key={`pil_${i}`} position={[p.x, -0.162, p.z]} material={ironMat}>
              <boxGeometry args={[0.012, 0.195, 0.012]} />
            </mesh>
          ))}

          {/* 7 slender horizontal iron cage slats (clear view into fire & glowing coals) */}
          {geometryData.barHeights.map((y, i) => (
            <mesh
              key={`bar_${i}`}
              position={[0, y, 0]}
              rotation={[Math.PI / 2, 0, Math.PI / 6]}
              material={ironMat}
            >
              <torusGeometry args={[0.065, 0.0024, 6, 6]} />
            </mesh>
          ))}

          {/* Glowing bed of hot embers & charred black coals inside the cage */}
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
          {geometryData.coals.map((c, i) => (
            <mesh
              key={`coal_${i}`}
              position={c.pos}
              rotation={[i * 0.7, i * 1.1, i * 0.4]}
              material={c.hot ? undefined : charredCoalMat}
            >
              <dodecahedronGeometry args={[c.scale, 0]} />
              {c.hot && (
                <meshStandardMaterial
                  color="#1f1109"
                  emissive="#d47b1e"
                  emissiveIntensity={1.35}
                  roughness={0.78}
                />
              )}
            </mesh>
          ))}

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
          <group ref={sparksRef}>
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <mesh key={`sp_${i}`}>
                <sphereGeometry args={[1, 5, 5]} />
                <meshBasicMaterial color="#e8b252" toneMapped={false} />
              </mesh>
            ))}
          </group>

          {/* Heavy hexagonal bottom iron base */}
          <mesh position={[0, -0.274, 0]} material={ironMat}>
            <cylinderGeometry args={[0.084, 0.084, 0.036, 6]} />
          </mesh>
          <mesh position={[0, -0.3, 0]}>
            <cylinderGeometry args={[0.072, 0.044, 0.02, 6]} />
            <meshStandardMaterial color="#3c3940" roughness={0.9} />
          </mesh>

          {/* Bottom upward & downward gold spikes */}
          {geometryData.botUpSpikes.map((sp, i) => (
            <mesh key={`bu_${i}`} position={sp.pos} rotation={sp.rot} material={antiqueGoldMat}>
              <coneGeometry args={[0.009, 0.042, 5]} />
            </mesh>
          ))}
          {geometryData.botDownSpikes.map((sp, i) => (
            <mesh key={`bd_${i}`} position={sp.pos} rotation={sp.rot} material={antiqueGoldMat}>
              <coneGeometry args={[0.0085, 0.04, 5]} />
            </mesh>
          ))}

          {/* Draping black iron chains */}
          {geometryData.chains.map((link, i) => (
            <mesh key={`ch_${i}`} position={link.pos} rotation={link.rot} material={ironMat}>
              <torusGeometry args={[0.009, 0.0026, 5, 8]} />
            </mesh>
          ))}

          {/* Real shadow-casting lantern light */}
          <pointLight
            ref={lightRef}
            position={[-0.06, -0.15, 0.04]}
            color="#d4a24e"
            intensity={7.6}
            distance={17}
            decay={2}
            castShadow
            shadow-mapSize-width={512}
            shadow-mapSize-height={512}
            shadow-bias={-0.0008}
            shadow-normalBias={0.045}
            shadow-camera-near={0.25}
            shadow-camera-far={16}
          />
        </group>
      </group>
    </group>
  );
}
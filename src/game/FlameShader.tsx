import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useVeyluneStore } from '../store/useVeyluneStore';

const FLAME_VERTEX = /* glsl */ `
  uniform float uTime;
  uniform float uFixedPhase;
  uniform float uZigZag;
  uniform float uPhotoSafe;
  uniform vec2 uLean;
  varying vec2 vUv;
  varying float vFlicker;

  void main() {
    vUv = uv;
    vec3 pos = position;

    #ifdef USE_INSTANCING
      mat4 instModel = modelMatrix * instanceMatrix;
    #else
      mat4 instModel = modelMatrix;
    #endif

    vec3 worldCenter = (instModel * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
    float phase = uFixedPhase >= 0.0
      ? uFixedPhase
      : fract(sin(dot(worldCenter.xz + worldCenter.y, vec2(12.9898, 78.233))) * 43758.5453) * 6.2831;

    float h = clamp(uv.y, 0.0, 1.0);
    float anim = 1.0 - step(0.5, uPhotoSafe);

    // Calm, steady natural candlelight when standing still (zero flicker in photosensitivity mode)
    float gentleBreath = sin(uTime * 2.1 + phase) * 0.01 * h * h * anim;
    float stretch = 1.0 + sin(uTime * 3.0 + phase) * 0.032 * h * anim;

    // Zig-zag flutter ONLY when walking or swinging (uZigZag > 0)
    float walkZigZag = (
      sin(uTime * 11.2 + phase + h * 7.2) * 0.13 +
      sin(uTime * 17.6 + phase * 1.4 - h * 5.0) * 0.055
    ) * uZigZag * h * h * anim;

    pos.x += gentleBreath + walkZigZag + uLean.x * h * h;
    pos.y *= stretch + uZigZag * 0.055 * sin(uTime * 13.5) * h * anim;

    vFlicker = mix(
      0.94 + 0.06 * sin(uTime * 4.0 + phase) + 0.05 * uZigZag * sin(uTime * 14.5 + phase),
      1.0,
      step(0.5, uPhotoSafe)
    );

    // Billboard horizontally toward camera while keeping flame upright
    vec4 mvOrigin = viewMatrix * instModel * vec4(0.0, 0.0, 0.0, 1.0);
    vec3 scaleVec = vec3(
      length(instModel[0].xyz),
      length(instModel[1].xyz),
      length(instModel[2].xyz)
    );
    mvOrigin.xy += vec2(pos.x * scaleVec.x, pos.y * scaleVec.y);
    gl_Position = projectionMatrix * mvOrigin;
  }
`;

const FLAME_FRAGMENT = /* glsl */ `
  varying vec2 vUv;
  varying float vFlicker;

  void main() {
    float y = vUv.y;
    float x = (vUv.x - 0.5) * 2.0;

    float width = sin(pow(clamp(y, 0.0, 1.0), 0.56) * 3.14159) * (1.0 - y * 0.34);
    float normX = abs(x) / max(0.001, width);
    float shape = 1.0 - smoothstep(0.32, 1.0, normX);
    shape *= smoothstep(0.0, 0.12, y) * (1.0 - smoothstep(0.86, 1.0, y));

    if (shape < 0.01) discard;

    float coreDist = length(vec2(x * 1.65, (y - 0.28) * 1.9));
    float core = exp(-coreDist * coreDist * 5.4);

    // Strictly bounded warm amber -> muted yellow -> ivory core (prevents blue HDR clipping)
    vec3 outerAmber = vec3(0.85, 0.48, 0.12);
    vec3 mutedYellow = vec3(1.25, 0.96, 0.42);
    vec3 ivoryCore = vec3(1.72, 1.6, 1.28);

    vec3 col = mix(outerAmber, mutedYellow, smoothstep(0.15, 0.72, shape));
    col = mix(col, ivoryCore, clamp(core * 1.08, 0.0, 1.0));
    col = clamp(col * vFlicker, 0.0, 1.85);

    gl_FragColor = vec4(col, shape * 0.94);
  }
`;

let sharedWorldFlameMat: THREE.ShaderMaterial | null = null;
let sharedFlameGeo: THREE.PlaneGeometry | null = null;
let sharedSmokeGeo: THREE.SphereGeometry | null = null;
let sharedEmberGeo: THREE.SphereGeometry | null = null;

export function getSharedFlameGeometry(): THREE.PlaneGeometry {
  if (!sharedFlameGeo) {
    sharedFlameGeo = new THREE.PlaneGeometry(0.105, 0.21, 4, 8);
    sharedFlameGeo.translate(0, 0.095, 0);
  }
  return sharedFlameGeo;
}

export function getSharedWorldFlameMaterial(): THREE.ShaderMaterial {
  if (!sharedWorldFlameMat) {
    sharedWorldFlameMat = new THREE.ShaderMaterial({
      vertexShader: FLAME_VERTEX,
      fragmentShader: FLAME_FRAGMENT,
      uniforms: {
        uTime: { value: 0 },
        uFixedPhase: { value: -1.0 },
        uZigZag: { value: 0.0 },
        uPhotoSafe: { value: 0.0 },
        uLean: { value: new THREE.Vector2(0, 0) },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
  }
  return sharedWorldFlameMat;
}

export function createHandFlameMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: FLAME_VERTEX,
    fragmentShader: FLAME_FRAGMENT,
    uniforms: {
      uTime: { value: 0 },
      uFixedPhase: { value: 1.73 },
      uZigZag: { value: 0.0 },
      uPhotoSafe: { value: 0.0 },
      uLean: { value: new THREE.Vector2(0, 0) },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
}

export function GlobalFlameClock() {
  const mat = useMemo(() => getSharedWorldFlameMaterial(), []);
  useFrame(({ clock }) => {
    const photoSafe = useVeyluneStore.getState().photosensitivityMode;
    mat.uniforms.uPhotoSafe.value = photoSafe ? 1.0 : 0.0;
    mat.uniforms.uTime.value = photoSafe ? 0 : clock.getElapsedTime();
  });
  return null;
}

export function sampleCandleFlicker(
  t: number,
  offset = 0,
  motion = 0,
  photoSafe = false
): number {
  if (photoSafe) return 1.0;
  const calm = 1.0 + Math.sin(t * 3.0 + offset) * 0.032 + Math.sin(t * 6.5 + offset * 1.4) * 0.018;
  const active = motion * (Math.sin(t * 14.2 + offset) * 0.075);
  return calm + active;
}

/**
 * Animated candle flame with smooth ignition bloom, smooth extinguish shrink,
 * brief glowing wick ember, and rising wispy smoke curl when snuffed out.
 */
export function AnimatedCandleFlame({
  isLit,
  position = [0, 0, 0],
  scale = 1,
}: {
  isLit: boolean;
  position?: [number, number, number];
  scale?: number;
}) {
  const flameMeshRef = useRef<THREE.Mesh>(null);
  const emberRef = useRef<THREE.Mesh>(null);
  const smoke1Ref = useRef<THREE.Mesh>(null);
  const smoke2Ref = useRef<THREE.Mesh>(null);
  const smoke3Ref = useRef<THREE.Mesh>(null);

  const prevLit = useRef(isLit);
  const flameProgress = useRef(isLit ? 1 : 0);
  const smokeTimer = useRef(99); // > 2 means inactive
  const emberTimer = useRef(99);

  const flameGeo = useMemo(() => getSharedFlameGeometry(), []);
  const flameMat = useMemo(() => getSharedWorldFlameMaterial(), []);
  const smokeGeo = useMemo(() => {
    if (!sharedSmokeGeo) sharedSmokeGeo = new THREE.SphereGeometry(0.028, 7, 7);
    return sharedSmokeGeo;
  }, []);
  const emberGeo = useMemo(() => {
    if (!sharedEmberGeo) sharedEmberGeo = new THREE.SphereGeometry(0.011, 6, 6);
    return sharedEmberGeo;
  }, []);

  const smokeMat1 = useMemo(
    () => new THREE.MeshBasicMaterial({ color: '#c4bfb6', transparent: true, opacity: 0, depthWrite: false }),
    []
  );
  const smokeMat2 = useMemo(
    () => new THREE.MeshBasicMaterial({ color: '#b5b0a8', transparent: true, opacity: 0, depthWrite: false }),
    []
  );
  const smokeMat3 = useMemo(
    () => new THREE.MeshBasicMaterial({ color: '#a39e98', transparent: true, opacity: 0, depthWrite: false }),
    []
  );
  const emberMat = useMemo(
    () => new THREE.MeshBasicMaterial({ color: '#d47928', transparent: true, opacity: 0, toneMapped: false }),
    []
  );

  useFrame(({ clock }, delta) => {
    const dt = Math.min(delta, 0.05);

    if (prevLit.current !== isLit) {
      if (!isLit) {
        // Trigger smoke wisp + wick ember when snuffed out
        smokeTimer.current = 0;
        emberTimer.current = 0;
      }
      prevLit.current = isLit;
    }

    // Smooth ignite / extinguish flame transition
    const target = isLit ? 1 : 0;
    const speed = isLit ? 9.5 : 13.0;
    flameProgress.current = THREE.MathUtils.lerp(
      flameProgress.current,
      target,
      1 - Math.exp(-speed * dt)
    );

    if (flameMeshRef.current) {
      const p = flameProgress.current;
      flameMeshRef.current.visible = p > 0.02;
      // Slight upward flare during ignition
      const yScale = scale * (p < 0.9 ? p * 1.12 : p);
      const xzScale = scale * Math.pow(Math.max(0.001, p), 0.75);
      flameMeshRef.current.scale.set(xzScale, yScale, xzScale);
    }

    // Glowing wick ember fades over 1.2s after snuffing
    if (emberTimer.current < 1.3) {
      emberTimer.current += dt;
      const eFade = Math.max(0, 1 - emberTimer.current / 1.2);
      emberMat.opacity = eFade * 0.95;
      if (emberRef.current) emberRef.current.visible = eFade > 0.02;
    } else if (emberRef.current) {
      emberRef.current.visible = false;
    }

    // 3 curling wisps of smoke drifting up over 2.0s after snuffing
    if (smokeTimer.current < 2.1) {
      smokeTimer.current += dt;
      const t = smokeTimer.current;
      const wisps = [
        { ref: smoke1Ref, mat: smokeMat1, delay: 0.0, drift: 1 },
        { ref: smoke2Ref, mat: smokeMat2, delay: 0.22, drift: -1 },
        { ref: smoke3Ref, mat: smokeMat3, delay: 0.45, drift: 0.7 },
      ];
      for (const w of wisps) {
        const age = t - w.delay;
        if (!w.ref.current) continue;
        if (age <= 0 || age >= 1.55) {
          w.ref.current.visible = false;
          w.mat.opacity = 0;
        } else {
          const norm = age / 1.55;
          w.ref.current.visible = true;
          const rise = norm * 0.42 * scale;
          const curlX = Math.sin(clock.getElapsedTime() * 2.8 + w.delay * 8) * 0.045 * norm * w.drift;
          const curlZ = Math.cos(clock.getElapsedTime() * 2.3 + w.delay * 6) * 0.035 * norm;
          w.ref.current.position.set(curlX, 0.04 + rise, curlZ);
          w.ref.current.scale.setScalar((0.6 + norm * 2.2) * scale);
          w.mat.opacity = Math.sin(norm * Math.PI) * 0.28;
        }
      }
    } else {
      if (smoke1Ref.current) smoke1Ref.current.visible = false;
      if (smoke2Ref.current) smoke2Ref.current.visible = false;
      if (smoke3Ref.current) smoke3Ref.current.visible = false;
    }
  });

  return (
    <group position={position}>
      <mesh ref={flameMeshRef} geometry={flameGeo} material={flameMat} />
      <mesh ref={emberRef} position={[0, 0.008, 0]} geometry={emberGeo} material={emberMat} visible={false} />
      <mesh ref={smoke1Ref} geometry={smokeGeo} material={smokeMat1} visible={false} />
      <mesh ref={smoke2Ref} geometry={smokeGeo} material={smokeMat2} visible={false} />
      <mesh ref={smoke3Ref} geometry={smokeGeo} material={smokeMat3} visible={false} />
    </group>
  );
}
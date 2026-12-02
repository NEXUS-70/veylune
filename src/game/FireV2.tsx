import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { setFireAudioSource } from '../audio/audioEngine';
import { getFireQualityConfig, isFireV2ActiveAt, sampleFireNoise } from '../lib/fireQuality';
import { getFloorProfile } from '../lib/floorProfile';
import { computeHellVisualState } from '../lib/hellSetPiece';
import { WALL_HEIGHT } from '../lib/world';
import { useVeyluneStore } from '../store/useVeyluneStore';
import { GeoCollector, normalizeForMerge } from './geometryUtils';

const MAX_EMBERS = 220;
const MAX_SMOKE = 12;

const HERO_FLAME_VERT = /* glsl */ `
  varying vec3 vLocalPos;
  varying vec3 vCamLocal;

  void main() {
    vLocalPos = position;
    vec4 camWorld = vec4(cameraPosition, 1.0);
    vCamLocal = (inverse(modelMatrix) * camWorld).xyz;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const HERO_FLAME_FRAG = /* glsl */ `
  uniform float uTime;
  uniform int uSteps;
  varying vec3 vLocalPos;
  varying vec3 vCamLocal;

  float hash31(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }

  float vnoise(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float n000 = hash31(i + vec3(0.0, 0.0, 0.0));
    float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
    float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
    float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
    float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
    float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
    float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
    float n111 = hash31(i + vec3(1.0, 1.0, 1.0));
    return mix(
      mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),
      mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y),
      f.z
    );
  }

  float fbm3(vec3 p) {
    float a = 0.55 * vnoise(p);
    float b = 0.30 * vnoise(p * 2.08 + vec3(1.7, -uTime * 0.9, 2.3));
    float c = 0.15 * vnoise(p * 4.15 - vec3(0.5, uTime * 1.4, 1.1));
    return a + b + c;
  }

  vec3 fireRamp(float temp) {
    vec3 darkTip = vec3(0.18, 0.04, 0.02);
    vec3 deepRed = vec3(0.88, 0.16, 0.04);
    vec3 orange = vec3(1.35, 0.56, 0.10);
    vec3 yellow = vec3(1.75, 1.25, 0.36);
    vec3 whiteHot = vec3(2.15, 1.98, 1.55);

    vec3 c = mix(darkTip, deepRed, smoothstep(0.05, 0.28, temp));
    c = mix(c, orange, smoothstep(0.28, 0.55, temp));
    c = mix(c, yellow, smoothstep(0.55, 0.80, temp));
    c = mix(c, whiteHot, smoothstep(0.80, 1.05, temp));
    return c;
  }

  void main() {
    // Back-face volume ray-march across unit box [-0.5..0.5, 0..1.4, -0.5..0.5]
    vec3 boxMin = vec3(-0.5, 0.0, -0.5);
    vec3 boxMax = vec3(0.5, 1.4, 0.5);
    vec3 rayDir = normalize(vLocalPos - vCamLocal);

    vec3 t0 = (boxMin - vCamLocal) / max(abs(rayDir), vec3(1e-5)) * sign(rayDir);
    vec3 t1 = (boxMax - vCamLocal) / max(abs(rayDir), vec3(1e-5)) * sign(rayDir);
    vec3 tNearV = min(t0, t1);
    vec3 tFarV = max(t0, t1);
    float tNear = max(0.0, max(tNearV.x, max(tNearV.y, tNearV.z)));
    float tFar = min(tFarV.x, min(tFarV.y, tFarV.z));

    if (tFar <= tNear) discard;

    float stepSize = (tFar - tNear) / float(uSteps);
    float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    vec3 accumColor = vec3(0.0);
    float accumAlpha = 0.0;

    for (int i = 0; i < 14; i++) {
      if (i >= uSteps || accumAlpha > 0.96) break;
      float t = tNear + (float(i) + dither) * stepSize;
      vec3 p = vCamLocal + rayDir * t;

      float h = clamp(p.y / 1.4, 0.0, 1.0);
      float taper = mix(0.42, 0.08, pow(h, 0.85));
      float rDist = length(p.xz) / max(0.04, taper);

      // Constant upward scroll prevents time-dependent vertical noise compression
      float stretchY = mix(2.4, 1.5, h);
      vec3 np = vec3(p.x * 3.2, p.y * stretchY - uTime * 1.9, p.z * 3.2);
      float n = fbm3(np);

      float edgeSoft = smoothstep(0.5, 0.22, max(abs(p.x), abs(p.z)));
      float density = smoothstep(1.05, 0.12, rDist + (n - 0.5) * 0.95) * edgeSoft;
      density *= smoothstep(0.0, 0.10, h) * (1.0 - smoothstep(0.55, 1.0, h));

      if (density > 0.01) {
        float temp = clamp(density * (1.25 - h * 0.72) + (n - 0.4) * 0.35, 0.0, 1.15);
        vec3 col = fireRamp(temp);
        float alpha = clamp(density * stepSize * 2.5, 0.0, 0.65);
        accumColor += (1.0 - accumAlpha) * col * alpha;
        accumAlpha += (1.0 - accumAlpha) * alpha;
      }
    }

    if (accumAlpha < 0.01) discard;
    gl_FragColor = vec4(accumColor, clamp(accumAlpha, 0.0, 0.98));
  }
`;

const HAZE_VERT = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;

  void main() {
    vUv = uv;
    vec3 pos = position;
    float wave = sin(pos.y * 6.0 - uTime * 5.2) * 0.045 * clamp(uv.y, 0.0, 1.0);
    pos.x += wave;
    vec4 mvPos = viewMatrix * modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    vec3 scaleVec = vec3(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz), 1.0);
    mvPos.xy += vec2(pos.x * scaleVec.x, pos.y * scaleVec.y);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const HAZE_FRAG = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;

  void main() {
    float dx = (vUv.x - 0.5) * 2.0;
    float fadeX = smoothstep(1.0, 0.15, abs(dx));
    float fadeY = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.25, vUv.y);
    float ripple = 0.5 + 0.5 * sin(vUv.y * 7.5 - uTime * 4.8 + cos(vUv.x * 9.0 + uTime * 2.3) * 1.6);
    float alpha = fadeX * fadeY * (0.04 + 0.06 * ripple);
    if (alpha < 0.008) discard;
    gl_FragColor = vec4(vec3(0.95, 0.56, 0.28), alpha);
  }
`;

const EMBER_VERT = /* glsl */ `
  attribute float aSize;
  attribute float aLife;
  varying float vLife;

  void main() {
    vLife = aLife;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = clamp(aSize * (160.0 / max(0.5, -mvPosition.z)), 1.5, 11.0);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const EMBER_FRAG = /* glsl */ `
  varying float vLife;

  void main() {
    float d = length(gl_PointCoord - vec2(0.5));
    if (d > 0.5) discard;
    float soft = 1.0 - smoothstep(0.15, 0.5, d);

    vec3 whiteHot = vec3(1.9, 1.7, 1.2);
    vec3 orange = vec3(1.4, 0.58, 0.12);
    vec3 red = vec3(0.95, 0.22, 0.05);
    vec3 ash = vec3(0.16, 0.12, 0.11);

    vec3 col = vLife < 0.25
      ? mix(whiteHot, orange, vLife / 0.25)
      : vLife < 0.65
        ? mix(orange, red, (vLife - 0.25) / 0.4)
        : mix(red, ash, (vLife - 0.65) / 0.35);
    float alpha = soft * (1.0 - smoothstep(0.75, 1.0, vLife));
    gl_FragColor = vec4(col, alpha);
  }
`;

function createSoftSmokeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 3, 32, 32, 31);
  grad.addColorStop(0, 'rgba(255, 255, 255, 0.88)');
  grad.addColorStop(0.45, 'rgba(180, 165, 155, 0.45)');
  grad.addColorStop(1, 'rgba(40, 35, 35, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Fire v2: volumetric low-step noise hero flame + curl-noise embers + fire-lit smoke
 * + half-res heat haze (off on Low quality) + ONE shared noise-driven fire light.
 */
export function FireV2() {
  const { camera } = useThree();
  const [cx, cz] = useVeyluneStore((s) => s.currentChunk);
  const currentFloor = useVeyluneStore((s) => s.currentFloor);
  const hellActive = useVeyluneStore((s) => s.hellActive);
  const photosensitivityMode = useVeyluneStore((s) => s.photosensitivityMode);
  const qualityPreset = useVeyluneStore((s) => s.qualityPreset);
  const config = useMemo(() => getFireQualityConfig(qualityPreset), [qualityPreset]);

  const floorProfile = useMemo(() => getFloorProfile(currentFloor), [currentFloor]);
  const isBurnFloor = floorProfile.rule === 'Burn';
  const fireActive = isFireV2ActiveAt(floorProfile.rule, currentFloor, cx, cz, hellActive);

  const fireAnchor: [number, number, number] = useMemo(() => {
    if (hellActive) return [camera.position.x, currentFloor * WALL_HEIGHT + 0.1, camera.position.z];
    if (isBurnFloor) return [0, currentFloor * WALL_HEIGHT + 1.38, 0];
    return [2.35, 0.48, -4.8];
  }, [hellActive, isBurnFloor, currentFloor, camera.position.x, camera.position.z]);

  const fireScale = hellActive ? 1.55 : isBurnFloor ? 1.25 : 0.78;

  const rootRef = useRef<THREE.Group>(null);
  const smokeMeshRef = useRef<THREE.InstancedMesh>(null);
  const flakeMeshRef = useRef<THREE.InstancedMesh>(null);
  const fireLightRef = useRef<THREE.PointLight>(null);

  const flakeGeo = useMemo(() => new THREE.PlaneGeometry(0.08, 0.11), []);
  const flakeMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: '#e85d1a',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.85,
        toneMapped: false,
      }),
    []
  );

  const tmpDummy = useRef(new THREE.Object3D());
  const tmpColor = useRef(new THREE.Color());
  const lightBaseColor = useRef(new THREE.Color('#ff6a22'));
  const lightHotColor = useRef(new THREE.Color('#ffb854'));

  const heroBoxGeo = useMemo(() => {
    const g = new THREE.BoxGeometry(1, 1.4, 1);
    g.translate(0, 0.7, 0);
    return g;
  }, []);

  const heroFlameMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: HERO_FLAME_VERT,
        fragmentShader: HERO_FLAME_FRAG,
        uniforms: {
          uTime: { value: 0 },
          uSteps: { value: config.raySteps },
        },
        transparent: true,
        depthWrite: false,
        side: THREE.BackSide,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      }),
    []
  );

  const hazeGeo = useMemo(() => {
    const g = new THREE.PlaneGeometry(1.15, 1.75, 4, 8);
    g.translate(0, 0.95, 0);
    return g;
  }, []);

  const hazeMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: HAZE_VERT,
        fragmentShader: HAZE_FRAG,
        uniforms: { uTime: { value: 0 } },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      }),
    []
  );

  const smokeTex = useMemo(() => createSoftSmokeTexture(), []);
  const smokeGeo = useMemo(() => new THREE.PlaneGeometry(1.0, 1.0), []);
  const smokeMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        map: smokeTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.34,
      }),
    [smokeTex]
  );

  const emberSeeds = useMemo(() => {
    const arr = [];
    for (let i = 0; i < MAX_EMBERS; i++) {
      const a = (i * 2.39996) % (Math.PI * 2);
      const r = 0.08 + ((i * 17) % 100) * 0.0038;
      arr.push({
        phase: (i * 0.618) % 1,
        angle: a,
        radius: r,
        speed: 0.45 + ((i * 29) % 100) * 0.0055,
        swirl: (i % 2 === 0 ? 1 : -1) * (1.2 + (i % 5) * 0.4),
        size: 0.032 + (i % 4) * 0.012,
      });
    }
    return arr;
  }, []);

  const emberBuffers = useMemo(() => {
    const pos = new Float32Array(MAX_EMBERS * 3);
    const size = new Float32Array(MAX_EMBERS);
    const life = new Float32Array(MAX_EMBERS);
    for (let i = 0; i < MAX_EMBERS; i++) {
      size[i] = emberSeeds[i].size;
      life[i] = emberSeeds[i].phase;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    geo.setAttribute('aLife', new THREE.BufferAttribute(life, 1));
    return geo;
  }, [emberSeeds]);

  const emberMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: EMBER_VERT,
        fragmentShader: EMBER_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      }),
    []
  );

  const brazierAssets = useMemo(() => {
    const basinRaw = new THREE.CylinderGeometry(0.46, 0.32, 0.24, 10);
    const standRaw = new THREE.CylinderGeometry(0.14, 0.24, 0.5, 8);
    const basinNorm = normalizeForMerge(basinRaw);
    const standNorm = normalizeForMerge(standRaw);
    const col = new GeoCollector();
    col.addTRS(basinNorm, 0, 0, 0);
    col.addTRS(standNorm, 0, -0.24, 0);
    const body = col.build()!;
    standNorm.dispose();
    const iron = new THREE.MeshStandardMaterial({
      color: '#1b1822',
      metalness: 0.72,
      roughness: 0.55,
    });
    const coal = new THREE.MeshStandardMaterial({
      color: '#2b0904',
      emissive: '#d64512',
      emissiveIntensity: 1.35,
      roughness: 0.85,
    });
    return { body, coalGeo: basinNorm, iron, coal };
  }, []);

  useEffect(() => {
    heroFlameMat.uniforms.uSteps.value = config.raySteps;
    emberBuffers.setDrawRange(0, config.emberCount);
    if (smokeMeshRef.current) {
      smokeMeshRef.current.count = config.smokeCount;
    }
  }, [config, emberBuffers, heroFlameMat]);

  useEffect(() => {
    return () => {
      heroBoxGeo.dispose();
      heroFlameMat.dispose();
      hazeGeo.dispose();
      hazeMat.dispose();
      smokeTex.dispose();
      smokeGeo.dispose();
      smokeMat.dispose();
      emberBuffers.dispose();
      emberMat.dispose();
      brazierAssets.body.dispose();
      brazierAssets.coalGeo.dispose();
      brazierAssets.iron.dispose();
      brazierAssets.coal.dispose();
      flakeGeo.dispose();
      flakeMat.dispose();
      setFireAudioSource(false);
    };
  }, [
    heroBoxGeo,
    heroFlameMat,
    hazeGeo,
    hazeMat,
    smokeTex,
    smokeGeo,
    smokeMat,
    emberBuffers,
    emberMat,
    brazierAssets,
    flakeGeo,
    flakeMat,
  ]);

  useEffect(() => {
    setFireAudioSource(fireActive, fireAnchor[0], fireAnchor[1], fireAnchor[2], fireScale);
  }, [fireActive, fireAnchor, fireScale]);

  useFrame(({ clock }) => {
    if (!fireActive) return;
    const t = clock.getElapsedTime();
    heroFlameMat.uniforms.uTime.value = photosensitivityMode ? 0 : t;
    if (config.hazeEnabled) hazeMat.uniforms.uTime.value = photosensitivityMode ? 0 : t;

    if (hellActive && rootRef.current) {
      rootRef.current.position.set(
        camera.position.x,
        currentFloor * WALL_HEIGHT + 0.05,
        camera.position.z
      );
    }

    // Step GPU curl embers up to active quality preset count
    const posAttr = emberBuffers.getAttribute('position') as THREE.BufferAttribute;
    const lifeAttr = emberBuffers.getAttribute('aLife') as THREE.BufferAttribute;
    for (let i = 0; i < config.emberCount; i++) {
      const s = emberSeeds[i];
      const life = (s.phase + t * s.speed) % 1;
      const swirlAng = s.angle + t * s.swirl + life * 3.4;
      const rad = s.radius * (0.6 + life * 1.9);
      const y = life < 0.82 ? life * 2.15 : 1.76 - (life - 0.82) * 3.2; // later ash gently falls
      posAttr.setXYZ(i, Math.cos(swirlAng) * rad, Math.max(0.05, y), Math.sin(swirlAng) * rad);
      lifeAttr.setX(i, life);
    }
    posAttr.needsUpdate = true;
    lifeAttr.needsUpdate = true;

    // Step pooled smoke sprites lit amber near base & cooling dark above
    const smMesh = smokeMeshRef.current;
    if (smMesh) {
      const dummy = tmpDummy.current;
      const col = tmpColor.current;
      for (let i = 0; i < config.smokeCount; i++) {
        const life = ((i / MAX_SMOKE) + t * 0.22) % 1;
        const driftX = Math.sin(t * 0.8 + i * 1.9) * (0.12 + life * 0.35);
        const driftZ = Math.cos(t * 0.7 + i * 2.3) * (0.12 + life * 0.35);
        const scale = 0.55 + life * 1.45;
        dummy.position.set(driftX, 0.75 + life * 2.2, driftZ);
        dummy.quaternion.copy(camera.quaternion);
        dummy.scale.setScalar(scale);
        dummy.updateMatrix();
        smMesh.setMatrixAt(i, dummy.matrix);

        // Fire-lit bottom amber fading to cool charcoal soot higher up
        const warm = Math.max(0, 1 - life * 1.65);
        col.setRGB(0.14 + warm * 0.55, 0.11 + warm * 0.22, 0.1 + warm * 0.04);
        smMesh.setColorAt(i, col);
      }
      smMesh.count = config.smokeCount;
      smMesh.instanceMatrix.needsUpdate = true;
      if (smMesh.instanceColor) smMesh.instanceColor.needsUpdate = true;
    }

    // Floating burning paper flakes on Burn floors / Hell event
    const flMesh = flakeMeshRef.current;
    if (flMesh) {
      const dummy = tmpDummy.current;
      const flCount = isBurnFloor || hellActive ? 24 : 8;
      for (let i = 0; i < flCount; i++) {
        const life = ((i * 0.13) + t * 0.19) % 1;
        const rad = 0.65 + (i % 7) * 0.55;
        const ang = i * 1.7 + t * 0.45;
        dummy.position.set(
          Math.cos(ang) * rad,
          0.35 + life * 3.8,
          Math.sin(ang) * rad
        );
        dummy.rotation.set(t * 1.8 + i, t * 1.3 + i * 0.5, Math.sin(t + i) * 0.8);
        dummy.scale.setScalar(1.0 - life * 0.65);
        dummy.updateMatrix();
        flMesh.setMatrixAt(i, dummy.matrix);
      }
      flMesh.count = flCount;
      flMesh.instanceMatrix.needsUpdate = true;
    }

    // ONE shared dynamic fire light driven by layered fire noise (no shadows)
    const lt = fireLightRef.current;
    if (lt) {
      const noise = photosensitivityMode ? 0.65 : sampleFireNoise(t);
      const hellVis = hellActive ? computeHellVisualState(t, photosensitivityMode) : null;
      const baseIntensity = hellActive ? 26 * (hellVis?.lightScale ?? 1.0) : 11.5;
      lt.intensity = baseIntensity * (0.65 + noise * 0.65);
      lt.color.copy(lightBaseColor.current).lerp(lightHotColor.current, noise);
    }
  });

  if (!fireActive) return null;

  return (
    <group ref={rootRef} position={fireAnchor} scale={fireScale}>
      {/* Wrought-iron origin/hearth vigil brazier bowl (merged basin+stand) */}
      {!hellActive && (
        <group position={[0, -0.1, 0]}>
          <mesh geometry={brazierAssets.body} material={brazierAssets.iron} />
          <mesh position={[0, 0.08, 0]} scale={[0.82, 0.35, 0.82]} geometry={brazierAssets.coalGeo} material={brazierAssets.coal} />
        </group>
      )}

      {/* Volumetric ray-marched hero noise flame */}
      <mesh geometry={heroBoxGeo} material={heroFlameMat} frustumCulled={false} />

      {/* GPU curl-noise rising embers */}
      <points
        geometry={emberBuffers}
        material={emberMat}
        frustumCulled={false}
      />

      {/* Pooled fire-lit smoke billows */}
      <instancedMesh
        ref={smokeMeshRef}
        args={[smokeGeo, smokeMat, MAX_SMOKE]}
        frustumCulled={false}
      />

      {/* Glowing burning paper flakes drifting above Burn-floor/Hell flames */}
      {(isBurnFloor || hellActive) && (
        <instancedMesh
          ref={flakeMeshRef}
          args={[flakeGeo, flakeMat, 24]}
          frustumCulled={false}
        />
      )}

      {/* Refracting heat haze shimmer above flames (disabled on Low preset or photosensitivity mode) */}
      {config.hazeEnabled && !photosensitivityMode && (
        <mesh
          geometry={hazeGeo}
          material={hazeMat}
          data-testid="fire-heat-haze"
          frustumCulled={false}
        />
      )}

      {/* ONE shared dynamic fire point light (light #4 of 4 budget, zero shadows) */}
      <pointLight
        ref={fireLightRef}
        position={[0, 0.85, 0]}
        color="#ff7a2c"
        intensity={12}
        distance={hellActive ? 26 : 14}
        decay={1.8}
      />
    </group>
  );
}

import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import {
  DUST_MOTE_COUNTS,
  MAX_ATMOSPHERE_DECALS,
  MAX_LIGHT_SHAFTS,
  getFloorDecalPlacements,
  getLightShaftPlacements,
  getThemeColorGrade,
} from '../lib/atmosphereGrade';
import { useVeyluneStore } from '../store/useVeyluneStore';
import { getDreamTextures } from './textures';

const NO_RAYCAST = () => {};

const SHAFT_VERT = `
  varying vec2 vUv;
  varying vec3 vViewNormal;
  varying vec3 vViewDir;
  void main() {
    vUv = uv;
    vec4 mvPos = vec4(position, 1.0);
    #ifdef USE_INSTANCING
      mvPos = instanceMatrix * mvPos;
      vViewNormal = normalize(normalMatrix * mat3(instanceMatrix) * normal);
    #else
      vViewNormal = normalize(normalMatrix * normal);
    #endif
    vec4 worldViewPos = modelViewMatrix * mvPos;
    vViewDir = normalize(-worldViewPos.xyz);
    gl_Position = projectionMatrix * worldViewPos;
  }
`;

const SHAFT_FRAG = `
  uniform vec3 uColor;
  uniform float uIntensity;
  varying vec2 vUv;
  varying vec3 vViewNormal;
  varying vec3 vViewDir;
  void main() {
    float edgeFade = pow(abs(dot(normalize(vViewNormal), normalize(vViewDir))), 1.7);
    float vertFade = smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.18, vUv.y);
    float alpha = edgeFade * vertFade * uIntensity;
    if (alpha < 0.003) discard;
    gl_FragColor = vec4(uColor, alpha);
  }
`;

const DUST_VERT = `
  attribute float aPhase;
  uniform float uTime;
  uniform vec3 uCandlePos;
  uniform float uOpacity;
  varying float vAlpha;
  void main() {
    vec3 drift = vec3(
      sin(uTime * 0.42 + aPhase * 6.2831) * 0.36,
      mod(position.y + uTime * 0.085 + aPhase, 2.6) - 1.15,
      cos(uTime * 0.37 + aPhase * 4.7123) * 0.36
    );
    vec3 worldPos = uCandlePos + vec3(position.x, 0.0, position.z) + drift;
    float d = length(worldPos - uCandlePos);
    float pool = 1.0 - smoothstep(1.4, 4.2, d);
    vAlpha = pool * uOpacity * (0.45 + 0.55 * sin(uTime * 1.4 + aPhase * 12.0));
    vec4 mv = modelViewMatrix * vec4(worldPos, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp(18.0 / max(0.5, -mv.z), 1.5, 4.5);
  }
`;

const DUST_FRAG = `
  uniform vec3 uColor;
  varying float vAlpha;
  void main() {
    float dist = length(gl_PointCoord - vec2(0.5));
    if (dist > 0.5) discard;
    float soft = (1.0 - smoothstep(0.1, 0.5, dist)) * vAlpha;
    if (soft < 0.01) discard;
    gl_FragColor = vec4(uColor, soft);
  }
`;

/** Global pooled floor decals, clerestory light shafts, and candle dust motes (<= 3 draw calls total). */
export function AtmosphereEffects() {
  const { camera } = useThree();
  const [cx, cz] = useVeyluneStore((s) => s.currentChunk);
  const currentFloor = useVeyluneStore((s) => s.currentFloor);
  const candleLit = useVeyluneStore((s) => s.candleLit);
  const qualityPreset = useVeyluneStore((s) => s.qualityPreset);
  const photosensitivityMode = useVeyluneStore((s) => s.photosensitivityMode);

  const textures = useMemo(() => getDreamTextures(), []);
  const grade = useMemo(() => getThemeColorGrade(currentFloor), [currentFloor]);

  const decalMeshRef = useRef<THREE.InstancedMesh>(null);
  const shaftMeshRef = useRef<THREE.InstancedMesh>(null);
  const dummyRef = useRef(new THREE.Object3D());
  const colorRef = useRef(new THREE.Color());

  const decalAssets = useMemo(() => {
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({
      map: textures.decalStain,
      color: '#ffffff',
      roughness: 0.9,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    return { geo, mat };
  }, [textures]);

  const shaftAssets = useMemo(() => {
    const geo = new THREE.ConeGeometry(1, 1, 16, 1, true);
    const mat = new THREE.ShaderMaterial({
      vertexShader: SHAFT_VERT,
      fragmentShader: SHAFT_FRAG,
      uniforms: {
        uColor: { value: new THREE.Color('#c8a564') },
        uIntensity: { value: 0.055 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    return { geo, mat };
  }, []);

  const dustAssets = useMemo(() => {
    const maxCount = DUST_MOTE_COUNTS.high;
    const positions = new Float32Array(maxCount * 3);
    const phases = new Float32Array(maxCount);
    for (let i = 0; i < maxCount; i++) {
      const a = i * 2.39996;
      const r = 0.25 + ((i * 73) % 100) * 0.032;
      positions[i * 3] = Math.cos(a) * r;
      positions[i * 3 + 1] = ((i * 37) % 100) * 0.026;
      positions[i * 3 + 2] = Math.sin(a) * r;
      phases[i] = ((i * 19) % 100) / 100;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geo.setDrawRange(0, maxCount);

    const mat = new THREE.ShaderMaterial({
      vertexShader: DUST_VERT,
      fragmentShader: DUST_FRAG,
      uniforms: {
        uTime: { value: 0 },
        uCandlePos: { value: new THREE.Vector3(0, 1.4, 0) },
        uOpacity: { value: 0.34 },
        uColor: { value: new THREE.Color('#ebd4a2') },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    return { geo, mat };
  }, []);

  useEffect(() => {
    shaftAssets.mat.uniforms.uColor.value.set(grade.shaftColorHex);
    shaftAssets.mat.uniforms.uIntensity.value = qualityPreset === 'low' ? 0.035 : 0.058;
    dustAssets.mat.uniforms.uColor.value.set(grade.dustTintHex);
  }, [grade, qualityPreset, shaftAssets, dustAssets]);

  useEffect(() => {
    dustAssets.geo.setDrawRange(0, DUST_MOTE_COUNTS[qualityPreset]);
  }, [qualityPreset, dustAssets]);

  useEffect(() => {
    const decals = getFloorDecalPlacements(cx, cz, currentFloor);
    const dMesh = decalMeshRef.current;
    const dummy = dummyRef.current;
    const col = colorRef.current;
    if (dMesh) {
      dMesh.count = decals.length;
      for (let i = 0; i < decals.length; i++) {
        const d = decals[i];
        dummy.position.set(d.x, d.y, d.z);
        dummy.rotation.set(0, d.rotY, 0);
        dummy.scale.set(d.scaleX, 1, d.scaleZ);
        dummy.updateMatrix();
        dMesh.setMatrixAt(i, dummy.matrix);
        col.set(d.tintHex);
        dMesh.setColorAt(i, col);
      }
      dMesh.instanceMatrix.needsUpdate = true;
      if (dMesh.instanceColor) dMesh.instanceColor.needsUpdate = true;
    }

    const shafts = getLightShaftPlacements(cx, cz, currentFloor);
    const sMesh = shaftMeshRef.current;
    if (sMesh) {
      sMesh.count = shafts.length;
      for (let i = 0; i < shafts.length; i++) {
        const s = shafts[i];
        dummy.position.set(s.x, s.y, s.z);
        dummy.rotation.set(s.rotX, 0, s.rotZ);
        dummy.scale.set(s.radius, s.height, s.radius);
        dummy.updateMatrix();
        sMesh.setMatrixAt(i, dummy.matrix);
      }
      sMesh.instanceMatrix.needsUpdate = true;
    }
  }, [cx, cz, currentFloor]);

  useEffect(() => {
    return () => {
      decalAssets.geo.dispose();
      decalAssets.mat.dispose();
      shaftAssets.geo.dispose();
      shaftAssets.mat.dispose();
      dustAssets.geo.dispose();
      dustAssets.mat.dispose();
    };
  }, [decalAssets, shaftAssets, dustAssets]);

  useFrame(({ clock }) => {
    const u = dustAssets.mat.uniforms;
    u.uTime.value = photosensitivityMode ? clock.getElapsedTime() * 0.45 : clock.getElapsedTime();
    u.uCandlePos.value.set(camera.position.x, camera.position.y - 0.16, camera.position.z);
    u.uOpacity.value = candleLit ? (qualityPreset === 'low' ? 0.22 : 0.34) : 0.04;
  });

  return (
    <group>
      <instancedMesh
        ref={decalMeshRef}
        args={[decalAssets.geo, decalAssets.mat, MAX_ATMOSPHERE_DECALS]}
        frustumCulled={false}
        raycast={NO_RAYCAST}
      />
      <instancedMesh
        ref={shaftMeshRef}
        args={[shaftAssets.geo, shaftAssets.mat, MAX_LIGHT_SHAFTS]}
        frustumCulled={false}
        raycast={NO_RAYCAST}
      />
      <points
        geometry={dustAssets.geo}
        material={dustAssets.mat}
        frustumCulled={false}
        raycast={NO_RAYCAST}
      />
    </group>
  );
}

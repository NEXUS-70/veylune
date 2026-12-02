import { useEffect, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';

const COUNT = 38;
const FIELD = 34;

interface FireflySeed {
  x: number;
  y: number;
  z: number;
  speed: number;
  phase: number;
  radius: number;
  baseSize: number;
  color: [number, number, number];
}

function wrap(value: number, center: number, span: number): number {
  const half = span / 2;
  return ((((value - center + half) % span) + span) % span) - half + center;
}

const VERTEX_SHADER = /* glsl */ `
  attribute float aSize;
  attribute float aAlpha;
  attribute vec3 aColor;
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vColor = aColor;
    vAlpha = aAlpha;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    float dist = max(1.2, -mvPosition.z);
    gl_PointSize = clamp(aSize * (48.0 / dist), 2.0, 9.5);
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv) * 2.0;
    if (d > 1.0) discard;

    float pinpoint = exp(-d * d * 34.0);
    float spread = exp(-d * d * 6.0) * 0.34 + pow(1.0 - d, 4.0) * 0.16;
    float intensity = (pinpoint + spread) * vAlpha;

    gl_FragColor = vec4(vColor * intensity * 1.1, intensity);
  }
`;

export function Jonakis() {
  const { camera } = useThree();

  const seeds = useMemo<FireflySeed[]>(() => {
    const arr: FireflySeed[] = [];
    for (let i = 0; i < COUNT; i++) {
      const pick = i % 10;
      const color: [number, number, number] =
        pick < 6
          ? [1.1, 0.86, 0.38]
          : pick < 8
            ? [1.05, 1.0, 0.9]
            : [0.62, 0.38, 0.84];

      arr.push({
        x: (Math.random() - 0.5) * FIELD,
        y: 0.75 + Math.random() * 5.8,
        z: (Math.random() - 0.5) * FIELD,
        speed: 0.18 + Math.random() * 0.38,
        phase: Math.random() * Math.PI * 2,
        radius: 0.4 + Math.random() * 0.85,
        baseSize: 0.24 + Math.random() * 0.3,
        color,
      });
    }
    return arr;
  }, []);

  const geometry = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    const positions = new Float32Array(COUNT * 3);
    const sizes = new Float32Array(COUNT);
    const alphas = new Float32Array(COUNT);
    const colors = new Float32Array(COUNT * 3);

    for (let i = 0; i < COUNT; i++) {
      const s = seeds[i];
      positions[i * 3] = s.x;
      positions[i * 3 + 1] = s.y;
      positions[i * 3 + 2] = s.z;
      sizes[i] = s.baseSize;
      alphas[i] = 0.5;
      colors[i * 3] = s.color[0];
      colors[i * 3 + 1] = s.color[1];
      colors[i * 3 + 2] = s.color[2];
    }

    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));
    geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    return geo;
  }, [seeds]);

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: VERTEX_SHADER,
        fragmentShader: FRAGMENT_SHADER,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      }),
    []
  );

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [geometry, material]);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    const camX = camera.position.x;
    const camZ = camera.position.z;

    const posAttr = geometry.getAttribute('position') as THREE.BufferAttribute;
    const sizeAttr = geometry.getAttribute('aSize') as THREE.BufferAttribute;
    const alphaAttr = geometry.getAttribute('aAlpha') as THREE.BufferAttribute;

    for (let i = 0; i < COUNT; i++) {
      const s = seeds[i];
      const wx = wrap(s.x + Math.sin(t * s.speed * 0.36 + s.phase) * s.radius, camX, FIELD);
      const wz = wrap(s.z + Math.cos(t * s.speed * 0.32 + s.phase) * s.radius, camZ, FIELD);
      const wy = s.y + Math.sin(t * s.speed * 0.7 + s.phase) * 0.3;

      const breath = 0.5 + 0.5 * Math.sin(t * (0.95 + s.speed * 0.65) + s.phase * 2.1);
      posAttr.setXYZ(i, wx, wy, wz);
      sizeAttr.setX(i, s.baseSize * (0.76 + breath * 0.4));
      alphaAttr.setX(i, 0.1 + breath * 0.64);
    }

    posAttr.needsUpdate = true;
    sizeAttr.needsUpdate = true;
    alphaAttr.needsUpdate = true;
  });

  return <points geometry={geometry} material={material} frustumCulled={false} />;
}
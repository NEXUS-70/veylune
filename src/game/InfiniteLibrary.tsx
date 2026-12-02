import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import {
  CHUNK_SIZE,
  WALL_HEIGHT,
  getChunkLayout,
  isWorldBlocked,
  type ChairPlacement,
  type ChunkLayout,
  type DeskPlacement,
  type DrawerItemKind,
  type GlassPatch,
  type HangingChain,
  type LooseFloorBook,
  type ShelfPlacement,
  type SkullPlacement,
} from '../lib/world';
import { createDarknessVigilLetter, createSilentSeatLetter } from '../lib/lore';
import { getDreamTextures, type DreamTextures } from './textures';
import { AnimatedCandleFlame, sampleCandleFlicker } from './FlameShader';
import { useVeyluneStore } from '../store/useVeyluneStore';

const RENDER_RADIUS = 1;
const NO_RAYCAST = () => null;

const MAT_ANTIQUE_GOLD = new THREE.MeshStandardMaterial({
  color: '#91753b',
  metalness: 0.66,
  roughness: 0.44,
});
const MAT_DARK_WOOD = new THREE.MeshStandardMaterial({
  color: '#141018',
  roughness: 0.82,
});
const MAT_DRAWER_INNER = new THREE.MeshStandardMaterial({
  color: '#1b1520',
  roughness: 0.88,
});
const MAT_PLUM_VELVET = new THREE.MeshStandardMaterial({
  color: '#251735',
  roughness: 0.94,
});
const MAT_DEEP_PLUM = new THREE.MeshStandardMaterial({
  color: '#1a1024',
  roughness: 0.95,
});
const MAT_IVORY_WAX = new THREE.MeshStandardMaterial({
  color: '#d9ceb8',
  roughness: 0.72,
});
const MAT_AGED_BONE = new THREE.MeshStandardMaterial({
  color: '#cfc4ad',
  roughness: 0.82,
});
const MAT_EYE_SOCKET = new THREE.MeshStandardMaterial({
  color: '#07050a',
  roughness: 0.96,
});
const MAT_STONE_RUBBLE = new THREE.MeshStandardMaterial({
  color: '#1d1924',
  roughness: 0.92,
});
const MAT_CRYSTAL = new THREE.MeshStandardMaterial({
  color: '#e0d6c2',
  roughness: 0.22,
  metalness: 0.3,
  transparent: true,
  opacity: 0.78,
});

const STACK_COLORS = ['#18151d', '#2b1d38', '#8a713c', '#cfc4ae', '#211929'];

const BOOK_SLOT_GEO = new THREE.BoxGeometry(0.3, 0.66, 0.16);
const GLASS_SHARD_GEO = new THREE.BoxGeometry(1, 0.014, 1);
const BOOK_EDGE_GEO = new THREE.EdgesGeometry(BOOK_SLOT_GEO);
const BOOK_GLOW_LINE_MAT = new THREE.LineBasicMaterial({
  color: '#d8b768',
  transparent: true,
  opacity: 0.82,
  toneMapped: false,
});
const BOOK_HOVER_MAT = new THREE.MeshStandardMaterial({
  color: '#281d36',
  emissive: '#78602c',
  emissiveIntensity: 0.22,
  roughness: 0.76,
  polygonOffset: true,
  polygonOffsetFactor: -2,
});
const BOOK_EDITED_MAT = new THREE.MeshStandardMaterial({
  color: '#221730',
  emissive: '#5c4922',
  emissiveIntensity: 0.12,
  roughness: 0.8,
  polygonOffset: true,
  polygonOffsetFactor: -1,
});

function SkullProp({ skull }: { skull: SkullPlacement }) {
  const isOff = useVeyluneStore((s) =>
    skull.lightId ? Boolean(s.extinguishedLights?.[skull.lightId]) : true
  );
  const interact = useMemo(
    () =>
      skull.lightId
        ? {
            type: 'light' as const,
            id: skull.lightId,
            label: isOff ? 'Light skull candle' : 'Extinguish skull candle',
          }
        : undefined,
    [skull.lightId, isOff]
  );

  return (
    <group
      position={[skull.x, skull.y, skull.z]}
      rotation={[0, skull.rotY, 0]}
      scale={skull.scale}
    >
      <mesh position={[0, 0.12, 0]} material={MAT_AGED_BONE} castShadow>
        <sphereGeometry args={[0.115, 12, 10]} />
      </mesh>
      <mesh position={[0, 0.055, 0.055]} material={MAT_AGED_BONE}>
        <boxGeometry args={[0.12, 0.085, 0.1]} />
      </mesh>
      <mesh position={[-0.04, 0.11, 0.098]} material={MAT_EYE_SOCKET}>
        <sphereGeometry args={[0.026, 8, 8]} />
      </mesh>
      <mesh position={[0.04, 0.11, 0.098]} material={MAT_EYE_SOCKET}>
        <sphereGeometry args={[0.026, 8, 8]} />
      </mesh>
      <mesh position={[0, 0.075, 0.105]} material={MAT_EYE_SOCKET}>
        <coneGeometry args={[0.016, 0.032, 4]} />
      </mesh>
      {skull.withCandle && (
        <group position={[0, 0.22, 0]}>
          {interact && (
            <mesh position={[0, 0.08, 0]} userData={{ interactable: interact }}>
              <cylinderGeometry args={[0.18, 0.18, 0.34, 8]} />
              <meshBasicMaterial transparent opacity={0} depthWrite={false} />
            </mesh>
          )}
          <mesh position={[0, 0.07, 0]} material={MAT_IVORY_WAX}>
            <cylinderGeometry args={[0.022, 0.028, 0.14, 8]} />
          </mesh>
          <AnimatedCandleFlame isLit={!isOff} position={[0, 0.145, 0]} scale={0.72} />
        </group>
      )}
    </group>
  );
}

function DrapedIronChain({
  chain,
  ironMat,
}: {
  chain: HangingChain;
  ironMat: THREE.MeshStandardMaterial;
}) {
  const links = useMemo(() => {
    const s = new THREE.Vector3(...chain.start);
    const e = new THREE.Vector3(...chain.end);
    const arr: Array<{ pos: [number, number, number]; rot: [number, number, number] }> = [];
    for (let i = 0; i < chain.links; i++) {
      const t = (i + 0.5) / chain.links;
      const p = new THREE.Vector3().lerpVectors(s, e, t);
      p.y -= Math.sin(t * Math.PI) * chain.sag;
      const tN = Math.min(1, t + 0.05);
      const pN = new THREE.Vector3().lerpVectors(s, e, tN);
      pN.y -= Math.sin(tN * Math.PI) * chain.sag;
      const dir = pN.sub(p).normalize();
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      const eu = new THREE.Euler().setFromQuaternion(q);
      arr.push({
        pos: [p.x, p.y, p.z],
        rot: [eu.x, eu.y + (i % 2 === 0 ? 0 : Math.PI / 2), eu.z],
      });
    }
    return arr;
  }, [chain]);

  return (
    <group>
      {links.map((l, i) => (
        <mesh key={i} position={l.pos} rotation={l.rot} material={ironMat} raycast={NO_RAYCAST}>
          <torusGeometry args={[0.14, 0.032, 5, 8]} />
        </mesh>
      ))}
    </group>
  );
}

function GrandChandelier({
  lightId,
  y,
  ironMat,
}: {
  lightId: string;
  y: number;
  ironMat: THREE.MeshStandardMaterial;
}) {
  const isOff = useVeyluneStore((s) => Boolean(s.extinguishedLights?.[lightId]));
  const swayRef = useRef<THREE.Group>(null);
  const phase = useMemo(() => (lightId.charCodeAt(0) * 1.3 + lightId.length) % 6.28, [lightId]);

  const interact = useMemo(
    () => ({
      type: 'light' as const,
      id: lightId,
      label: isOff ? 'Light chandelier' : 'Extinguish chandelier',
    }),
    [lightId, isOff]
  );

  useFrame(({ clock }) => {
    if (!swayRef.current) return;
    const t = clock.getElapsedTime();
    swayRef.current.rotation.z = Math.sin(t * 0.45 + phase) * 0.012;
    swayRef.current.rotation.x = Math.cos(t * 0.37 + phase) * 0.009;
  });

  const outerCount = 10;
  const innerCount = 5;

  return (
    <group position={[0, WALL_HEIGHT, 0]}>
      <group ref={swayRef}>
        <group position={[0, y - WALL_HEIGHT, 0]}>
          <mesh position={[0, 0.35, 0]} userData={{ interactable: interact }}>
            <cylinderGeometry args={[1.68, 1.68, 1.5, 10]} />
            <meshBasicMaterial transparent opacity={0} depthWrite={false} />
          </mesh>

          <mesh position={[0, 1.85, 0]} material={ironMat}>
            <cylinderGeometry args={[0.032, 0.032, 3.4, 6]} />
          </mesh>
          <mesh position={[0, 0.32, 0]} material={MAT_ANTIQUE_GOLD}>
            <cylinderGeometry args={[0.09, 0.14, 0.95, 10]} />
          </mesh>
          <mesh position={[0, -0.35, 0]} material={MAT_ANTIQUE_GOLD}>
            <octahedronGeometry args={[0.14, 0]} />
          </mesh>

          <mesh rotation={[Math.PI / 2, 0, 0]} material={ironMat}>
            <torusGeometry args={[1.45, 0.052, 8, 28]} />
          </mesh>
          <mesh position={[0, 0.04, 0]} rotation={[Math.PI / 2, 0, 0]} material={MAT_ANTIQUE_GOLD}>
            <torusGeometry args={[1.47, 0.022, 6, 28]} />
          </mesh>

          <mesh position={[0, 0.68, 0]} rotation={[Math.PI / 2, 0, 0]} material={ironMat}>
            <torusGeometry args={[0.84, 0.038, 8, 22]} />
          </mesh>
          <mesh position={[0, 0.71, 0]} rotation={[Math.PI / 2, 0, 0]} material={MAT_ANTIQUE_GOLD}>
            <torusGeometry args={[0.86, 0.018, 6, 22]} />
          </mesh>

          {Array.from({ length: outerCount }).map((_, i) => {
            const angle = (i / outerCount) * Math.PI * 2;
            const cx = Math.cos(angle) * 1.45;
            const cz = Math.sin(angle) * 1.45;
            return (
              <group key={`out_${i}`}>
                <mesh
                  position={[cx * 0.5, 0.02, cz * 0.5]}
                  rotation={[0, -angle, Math.PI / 2]}
                  material={ironMat}
                >
                  <cylinderGeometry args={[0.018, 0.024, 1.45, 5]} />
                </mesh>
                <group position={[cx, 0.08, cz]}>
                  <mesh material={MAT_ANTIQUE_GOLD}>
                    <cylinderGeometry args={[0.075, 0.04, 0.04, 8]} />
                  </mesh>
                  <mesh position={[0, 0.13, 0]} material={MAT_IVORY_WAX}>
                    <cylinderGeometry args={[0.032, 0.036, 0.22, 8]} />
                  </mesh>
                  <mesh position={[0, -0.2, 0]} material={MAT_CRYSTAL}>
                    <octahedronGeometry args={[0.055, 0]} />
                  </mesh>
                  <AnimatedCandleFlame isLit={!isOff} position={[0, 0.24, 0]} scale={1.05} />
                </group>
              </group>
            );
          })}

          {Array.from({ length: innerCount }).map((_, i) => {
            const angle = (i / innerCount) * Math.PI * 2 + 0.3;
            const cx = Math.cos(angle) * 0.84;
            const cz = Math.sin(angle) * 0.84;
            return (
              <group key={`in_${i}`} position={[cx, 0.74, cz]}>
                <mesh material={MAT_ANTIQUE_GOLD}>
                  <cylinderGeometry args={[0.065, 0.035, 0.035, 8]} />
                </mesh>
                <mesh position={[0, 0.11, 0]} material={MAT_IVORY_WAX}>
                  <cylinderGeometry args={[0.028, 0.032, 0.19, 8]} />
                </mesh>
                <AnimatedCandleFlame isLit={!isOff} position={[0, 0.205, 0]} scale={0.92} />
              </group>
            );
          })}
        </group>
      </group>
    </group>
  );
}

function DrawerContents({
  item,
  ironMat,
}: {
  item: DrawerItemKind;
  ironMat: THREE.MeshStandardMaterial;
}) {
  if (item === 'empty') return null;

  if (item === 'scroll') {
    return (
      <group position={[0.02, 0.026, 0.12]} rotation={[0, 0.35, Math.PI / 2]}>
        <mesh material={MAT_IVORY_WAX}>
          <cylinderGeometry args={[0.024, 0.024, 0.26, 10]} />
        </mesh>
        <mesh material={MAT_PLUM_VELVET}>
          <cylinderGeometry args={[0.026, 0.026, 0.025, 10]} />
        </mesh>
      </group>
    );
  }

  if (item === 'key') {
    return (
      <group position={[-0.04, 0.014, 0.14]} rotation={[Math.PI / 2, 0, 0.6]}>
        <mesh position={[0, -0.05, 0]} material={MAT_ANTIQUE_GOLD}>
          <torusGeometry args={[0.024, 0.005, 6, 12]} />
        </mesh>
        <mesh position={[0, 0.02, 0]} material={MAT_ANTIQUE_GOLD}>
          <cylinderGeometry args={[0.0045, 0.0045, 0.11, 6]} />
        </mesh>
        <mesh position={[0.015, 0.055, 0]} material={MAT_ANTIQUE_GOLD}>
          <boxGeometry args={[0.028, 0.012, 0.008]} />
        </mesh>
      </group>
    );
  }

  if (item === 'watch') {
    return (
      <group position={[0.05, 0.015, 0.16]}>
        <mesh material={MAT_ANTIQUE_GOLD}>
          <cylinderGeometry args={[0.045, 0.045, 0.018, 14]} />
        </mesh>
        <mesh position={[0, 0.01, 0]} material={MAT_IVORY_WAX}>
          <cylinderGeometry args={[0.036, 0.036, 0.004, 14]} />
        </mesh>
      </group>
    );
  }

  if (item === 'ink_bottle') {
    return (
      <group position={[-0.06, 0.045, 0.14]}>
        <mesh material={ironMat}>
          <boxGeometry args={[0.065, 0.075, 0.065]} />
        </mesh>
        <mesh position={[0, 0.048, 0]} material={MAT_ANTIQUE_GOLD}>
          <cylinderGeometry args={[0.02, 0.022, 0.024, 8]} />
        </mesh>
      </group>
    );
  }

  if (item === 'candle_stub') {
    return (
      <group position={[0.02, 0.032, 0.15]}>
        <mesh material={MAT_IVORY_WAX}>
          <cylinderGeometry args={[0.026, 0.03, 0.065, 10]} />
        </mesh>
      </group>
    );
  }

  if (item === 'journal') {
    return (
      <group position={[0, 0.024, 0.12]} rotation={[0, -0.18, 0]}>
        <mesh material={MAT_PLUM_VELVET}>
          <boxGeometry args={[0.19, 0.036, 0.25]} />
        </mesh>
        <mesh position={[0.088, 0, 0]} material={MAT_IVORY_WAX}>
          <boxGeometry args={[0.018, 0.028, 0.23]} />
        </mesh>
      </group>
    );
  }

  if (item === 'mini_skull') {
    return (
      <group position={[0.02, 0.01, 0.14]} rotation={[0, 0.3, 0]} scale={0.52}>
        <mesh position={[0, 0.11, 0]} material={MAT_AGED_BONE}>
          <sphereGeometry args={[0.11, 10, 8]} />
        </mesh>
        <mesh position={[-0.035, 0.1, 0.09]} material={MAT_EYE_SOCKET}>
          <sphereGeometry args={[0.025, 6, 6]} />
        </mesh>
        <mesh position={[0.035, 0.1, 0.09]} material={MAT_EYE_SOCKET}>
          <sphereGeometry args={[0.025, 6, 6]} />
        </mesh>
      </group>
    );
  }

  return (
    <group position={[0, 0.014, 0.16]} rotation={[Math.PI / 2, 0, 0.25]}>
      <mesh position={[-0.035, 0, 0]} material={MAT_ANTIQUE_GOLD}>
        <torusGeometry args={[0.022, 0.003, 6, 14]} />
      </mesh>
      <mesh position={[0.035, 0, 0]} material={MAT_ANTIQUE_GOLD}>
        <torusGeometry args={[0.022, 0.003, 6, 14]} />
      </mesh>
      <mesh position={[0, 0, 0]} material={MAT_ANTIQUE_GOLD}>
        <boxGeometry args={[0.028, 0.004, 0.004]} />
      </mesh>
    </group>
  );
}

function InteractiveDrawer({
  drawerId,
  y,
  item,
  woodMat,
  ironMat,
}: {
  drawerId: string;
  y: number;
  item: DrawerItemKind;
  woodMat: THREE.MeshStandardMaterial;
  ironMat: THREE.MeshStandardMaterial;
}) {
  const isOpen = useVeyluneStore((s) => Boolean(s.openDrawers?.[drawerId]));
  const groupRef = useRef<THREE.Group>(null);

  const interact = useMemo(
    () => ({
      type: 'drawer' as const,
      id: drawerId,
      label: isOpen ? 'Close drawer' : 'Open drawer',
    }),
    [drawerId, isOpen]
  );

  useFrame((_, delta) => {
    if (!groupRef.current) return;
    const targetZ = isOpen ? 0.44 : 0;
    groupRef.current.position.z = THREE.MathUtils.lerp(
      groupRef.current.position.z,
      targetZ,
      1 - Math.exp(-10 * Math.min(delta, 0.05))
    );
  });

  return (
    <group ref={groupRef} position={[0, y, 0]}>
      <mesh
        position={[0, 0, 0.455]}
        material={woodMat}
        userData={{ interactable: interact }}
        castShadow
      >
        <boxGeometry args={[0.49, 0.195, 0.03]} />
      </mesh>
      <mesh
        position={[0, 0, 0.485]}
        material={MAT_ANTIQUE_GOLD}
        userData={{ interactable: interact }}
      >
        <boxGeometry args={[0.14, 0.024, 0.026]} />
      </mesh>
      <mesh
        position={[0, -0.082, 0.02]}
        material={MAT_DRAWER_INNER}
        userData={{ interactable: interact }}
        receiveShadow
      >
        <boxGeometry args={[0.45, 0.02, 0.86]} />
      </mesh>
      <mesh
        position={[-0.225, -0.005, 0.02]}
        material={MAT_DRAWER_INNER}
        userData={{ interactable: interact }}
      >
        <boxGeometry args={[0.022, 0.17, 0.86]} />
      </mesh>
      <mesh
        position={[0.225, -0.005, 0.02]}
        material={MAT_DRAWER_INNER}
        userData={{ interactable: interact }}
      >
        <boxGeometry args={[0.022, 0.17, 0.86]} />
      </mesh>
      <mesh
        position={[0, -0.005, -0.4]}
        material={MAT_DRAWER_INNER}
        userData={{ interactable: interact }}
      >
        <boxGeometry args={[0.45, 0.17, 0.022]} />
      </mesh>

      <group position={[0, -0.07, 0]}>
        <DrawerContents item={item} ironMat={ironMat} />
      </group>
    </group>
  );
}

function InteractiveDesk({
  desk,
  textures,
  woodMat,
  ironMat,
}: {
  desk: DeskPlacement;
  textures: DreamTextures;
  woodMat: THREE.MeshStandardMaterial;
  ironMat: THREE.MeshStandardMaterial;
}) {
  const candleId = `${desk.id}_candles`;
  const candlesOff = useVeyluneStore((s) => Boolean(s.extinguishedLights?.[candleId]));

  const candleInteract = useMemo(
    () => ({
      type: 'light' as const,
      id: candleId,
      label: candlesOff ? 'Light desk candles' : 'Extinguish desk candles',
    }),
    [candleId, candlesOff]
  );

  return (
    <group position={[desk.localX, 0, desk.localZ]} rotation={[0, desk.rotY, 0]}>
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.014, 0]}
        receiveShadow
        userData={{ placeable: true }}
      >
        <planeGeometry args={[5.2, 4.0]} />
        <meshStandardMaterial map={textures.rug} roughness={0.95} />
      </mesh>

      <mesh
        position={[0, 0.88, 0]}
        material={woodMat}
        castShadow
        receiveShadow
        userData={{ placeable: true }}
      >
        <boxGeometry args={[2.45, 0.09, 1.25]} />
      </mesh>
      <mesh
        position={[0, 0.93, 0.06]}
        material={MAT_DEEP_PLUM}
        receiveShadow
        userData={{ placeable: true }}
      >
        <boxGeometry args={[1.04, 0.012, 0.62]} />
      </mesh>
      <mesh position={[0, 0.825, 0]} material={MAT_ANTIQUE_GOLD}>
        <boxGeometry args={[2.49, 0.024, 1.29]} />
      </mesh>

      {[-0.86, 0.86].map((dx, sideIdx) => (
        <group key={dx} position={[dx, 0, 0]}>
          <mesh position={[-0.275, 0.42, 0]} material={MAT_DARK_WOOD} castShadow receiveShadow>
            <boxGeometry args={[0.04, 0.82, 0.98]} />
          </mesh>
          <mesh position={[0.275, 0.42, 0]} material={MAT_DARK_WOOD} castShadow receiveShadow>
            <boxGeometry args={[0.04, 0.82, 0.98]} />
          </mesh>
          <mesh position={[0, 0.42, -0.47]} material={MAT_DARK_WOOD} castShadow>
            <boxGeometry args={[0.56, 0.82, 0.04]} />
          </mesh>
          <mesh position={[0, 0.03, 0]} material={MAT_DARK_WOOD}>
            <boxGeometry args={[0.58, 0.06, 1.0]} />
          </mesh>

          {[0.68, 0.44, 0.2].map((dy, rowIdx) => (
            <InteractiveDrawer
              key={rowIdx}
              drawerId={`${desk.id}_d_${sideIdx}_${rowIdx}`}
              y={dy}
              item={desk.drawerItems?.[sideIdx * 3 + rowIdx] ?? 'empty'}
              woodMat={woodMat}
              ironMat={ironMat}
            />
          ))}
        </group>
      ))}

      <group position={[-0.22, 0.945, 0.04]} rotation={[0, 0.14, 0]}>
        <mesh position={[-0.1, 0.01, 0]} rotation={[0, 0, 0.08]} material={MAT_IVORY_WAX}>
          <boxGeometry args={[0.2, 0.02, 0.28]} />
        </mesh>
        <mesh position={[0.1, 0.01, 0]} rotation={[0, 0, -0.08]} material={MAT_IVORY_WAX}>
          <boxGeometry args={[0.2, 0.02, 0.28]} />
        </mesh>
      </group>
      <group position={[0.38, 0.935, -0.14]}>
        <mesh position={[0, 0.035, 0]} material={ironMat}>
          <cylinderGeometry args={[0.032, 0.04, 0.07, 8]} />
        </mesh>
        <mesh position={[0.04, 0.15, -0.02]} rotation={[0.22, 0, -0.3]} material={MAT_IVORY_WAX}>
          <coneGeometry args={[0.013, 0.26, 6]} />
        </mesh>
      </group>

      {desk.hasSkullCandle && (
        <SkullProp
          skull={{
            x: -0.92,
            y: 0.925,
            z: -0.32,
            rotY: 0.45,
            scale: 0.82,
            withCandle: false,
          }}
        />
      )}

      <group position={[0.84, 0.925, -0.28]}>
        <mesh position={[0, 0.14, 0]} userData={{ interactable: candleInteract }}>
          <cylinderGeometry args={[0.24, 0.24, 0.42, 8]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
        <mesh position={[0, 0.014, 0]} material={MAT_ANTIQUE_GOLD}>
          <cylinderGeometry args={[0.16, 0.18, 0.024, 12]} />
        </mesh>
        <mesh
          position={[0.02, 0.005, 0.02]}
          rotation={[-Math.PI / 2, 0, 0]}
          material={MAT_IVORY_WAX}
        >
          <circleGeometry args={[0.19, 12]} />
        </mesh>
        {[
          { x: 0, z: 0, h: 0.23 },
          { x: 0.08, z: 0.04, h: 0.14 },
          { x: -0.07, z: 0.05, h: 0.18 },
        ].map((c, i) => (
          <group key={i} position={[c.x, 0.02, c.z]}>
            <mesh position={[0, c.h / 2, 0]} material={MAT_IVORY_WAX}>
              <cylinderGeometry args={[0.024, 0.028, c.h, 8]} />
            </mesh>
            <AnimatedCandleFlame isLit={!candlesOff} position={[0, c.h + 0.005, 0]} scale={0.76} />
          </group>
        ))}
      </group>
    </group>
  );
}

/** Sculpted Gothic Victorian Wingback Armchair */
function InteractiveChair({ chair }: { chair: ChairPlacement }) {
  const broken = Boolean(chair.broken);
  const interact = useMemo(
    () =>
      broken
        ? undefined
        : {
            type: 'chair' as const,
            id: chair.id,
            label: 'Sit in chair',
            data: {
              seatPos: [chair.worldX, 1.24, chair.worldZ],
              lookAt: [chair.lookX, chair.lookZ],
            },
          },
    [chair, broken]
  );

  const clickUserData = interact ? { interactable: interact } : undefined;

  return (
    <group
      position={[chair.localX, broken ? 0.38 : 0, chair.localZ]}
      rotation={[broken ? 1.38 : 0, chair.rotY, broken ? 0.32 : 0]}
    >
      {[
        [-0.31, -0.29],
        [0.31, -0.29],
        [-0.31, 0.29],
        [0.31, 0.29],
      ].map(([x, z], i) => (
        <group key={i} position={[x, 0, z]}>
          <mesh position={[0, 0.22, 0]} material={MAT_DARK_WOOD} castShadow>
            <cylinderGeometry args={[0.036, 0.024, 0.44, 8]} />
          </mesh>
          <mesh position={[0, 0.025, 0]} material={MAT_ANTIQUE_GOLD}>
            <sphereGeometry args={[0.032, 8, 6]} />
          </mesh>
        </group>
      ))}

      <mesh position={[0, 0.42, 0]} material={MAT_DARK_WOOD} castShadow>
        <boxGeometry args={[0.74, 0.09, 0.7]} />
      </mesh>
      <mesh position={[0, 0.385, 0.352]} material={MAT_ANTIQUE_GOLD}>
        <boxGeometry args={[0.68, 0.018, 0.012]} />
      </mesh>

      <mesh
        position={[0, 0.51, 0.02]}
        material={MAT_PLUM_VELVET}
        castShadow
        receiveShadow
        userData={interact ? { interactable: interact, placeable: true } : { placeable: true }}
      >
        <boxGeometry args={[0.68, 0.13, 0.64]} />
      </mesh>
      <mesh
        position={[0, 0.51, 0.33]}
        rotation={[0, 0, Math.PI / 2]}
        material={MAT_PLUM_VELVET}
        userData={clickUserData}
      >
        <cylinderGeometry args={[0.065, 0.065, 0.68, 10]} />
      </mesh>

      <group position={[0, 1.02, -0.3]} rotation={[-0.1, 0, 0]}>
        <mesh material={MAT_DARK_WOOD} castShadow userData={clickUserData}>
          <boxGeometry args={[0.76, 1.02, 0.1]} />
        </mesh>
        <mesh position={[0, 0.01, 0.04]} material={MAT_PLUM_VELVET} userData={clickUserData}>
          <boxGeometry args={[0.64, 0.9, 0.08]} />
        </mesh>
        {[
          [-0.16, 0.2],
          [0.16, 0.2],
          [0, 0.02],
          [-0.16, -0.16],
          [0.16, -0.16],
        ].map(([bx, by], bi) => (
          <mesh key={bi} position={[bx, by, 0.085]} material={MAT_ANTIQUE_GOLD}>
            <sphereGeometry args={[0.014, 6, 6]} />
          </mesh>
        ))}

        <mesh position={[0, 0.52, 0]} rotation={[Math.PI / 2, 0, 0]} material={MAT_DARK_WOOD}>
          <cylinderGeometry args={[0.38, 0.38, 0.11, 14, 1, false, -Math.PI / 2, Math.PI]} />
        </mesh>
        <mesh position={[0, 0.58, 0.04]} material={MAT_ANTIQUE_GOLD}>
          <octahedronGeometry args={[0.045, 0]} />
        </mesh>

        {[-0.36, 0.36].map((sx, si) => (
          <mesh
            key={si}
            position={[sx, 0.18, 0.13]}
            rotation={[0, sx < 0 ? 0.22 : -0.22, 0]}
            material={MAT_DEEP_PLUM}
            castShadow
            userData={clickUserData}
          >
            <boxGeometry args={[0.08, 0.58, 0.24]} />
          </mesh>
        ))}
      </group>

      {[-0.36, 0.36].map((sx, si) => (
        <group key={si} position={[sx, 0.7, 0.04]}>
          <mesh
            rotation={[Math.PI / 2, 0, 0]}
            material={MAT_DEEP_PLUM}
            castShadow
            userData={clickUserData}
          >
            <cylinderGeometry args={[0.068, 0.068, 0.62, 10]} />
          </mesh>
          <mesh position={[0, -0.13, 0.25]} material={MAT_DARK_WOOD}>
            <cylinderGeometry args={[0.032, 0.038, 0.26, 8]} />
          </mesh>
          <mesh position={[0, -0.02, 0.315]} material={MAT_ANTIQUE_GOLD}>
            <sphereGeometry args={[0.025, 6, 6]} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function InteractiveCandelabra({
  lightId,
  x,
  z,
  ironMat,
}: {
  lightId: string;
  x: number;
  z: number;
  ironMat: THREE.MeshStandardMaterial;
}) {
  const isOff = useVeyluneStore((s) => Boolean(s.extinguishedLights?.[lightId]));
  const interact = useMemo(
    () => ({
      type: 'light' as const,
      id: lightId,
      label: isOff ? 'Light candelabra' : 'Extinguish candelabra',
    }),
    [lightId, isOff]
  );

  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, 1.4, 0]} userData={{ interactable: interact }}>
        <cylinderGeometry args={[0.35, 0.35, 1.6, 8]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
      <mesh position={[0, 0.04, 0]} material={ironMat} castShadow>
        <cylinderGeometry args={[0.22, 0.28, 0.08, 10]} />
      </mesh>
      <mesh position={[0, 0.98, 0]} material={ironMat} castShadow>
        <cylinderGeometry args={[0.026, 0.042, 1.88, 8]} />
      </mesh>
      <mesh position={[0, 1.88, 0]} material={MAT_ANTIQUE_GOLD}>
        <boxGeometry args={[0.48, 0.035, 0.035]} />
      </mesh>
      {[-0.2, 0, 0.2].map((ox, i) => {
        const ch = i === 1 ? 0.24 : 0.17;
        return (
          <group key={i} position={[ox, 1.9, 0]}>
            <mesh position={[0, ch / 2, 0]} material={MAT_IVORY_WAX}>
              <cylinderGeometry args={[0.024, 0.028, ch, 8]} />
            </mesh>
            <AnimatedCandleFlame isLit={!isOff} position={[0, ch + 0.005, 0]} scale={0.84} />
          </group>
        );
      })}
    </group>
  );
}

/** Smoothly slides forward without blocking raycasts (eliminates book hover flicker) */
function AnimatedHoveredBook({
  side,
  row,
  col,
}: {
  side: number;
  row: number;
  col: number;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const slideRef = useRef(0);

  const targetY = 0.18 + row * 0.96 + 0.44;
  const targetZ = -1.25 + (col + 0.5) * 0.25;

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    slideRef.current = THREE.MathUtils.lerp(slideRef.current, 1, 1 - Math.exp(-14 * dt));
    if (groupRef.current) {
      const pullOut = 0.23 + slideRef.current * 0.15;
      groupRef.current.position.set(side * pullOut, targetY, targetZ);
      groupRef.current.rotation.z = side * slideRef.current * -0.04;
    }
  });

  return (
    <group ref={groupRef} position={[side * 0.23, targetY, targetZ]}>
      <mesh geometry={BOOK_SLOT_GEO} material={BOOK_HOVER_MAT} raycast={NO_RAYCAST} />
      <lineSegments
        geometry={BOOK_EDGE_GEO}
        material={BOOK_GLOW_LINE_MAT}
        scale={[1.03, 1.02, 1.06]}
        raycast={NO_RAYCAST}
      />
    </group>
  );
}

function InteractiveBookshelf({
  shelf,
  textures,
  cx,
  cz,
}: {
  shelf: ShelfPlacement;
  textures: DreamTextures;
  cx: number;
  cz: number;
}) {
  const hoveredBookSlot = useVeyluneStore((s) => s.hoveredBookSlot);
  const editedBooks = useVeyluneStore((s) => s.editedBooks);

  const interact = useMemo(
    () => ({
      type: 'bookshelf' as const,
      id: shelf.id,
      label: 'Open book',
      data: { cx, cz },
    }),
    [shelf.id, cx, cz]
  );

  const isHoveredShelf = hoveredBookSlot?.shelfId === shelf.id;
  const editedOnThisShelf = useMemo(
    () => Object.values(editedBooks ?? {}).filter((b) => b.shelf_id === shelf.id),
    [editedBooks, shelf.id]
  );

  return (
    <group
      position={[shelf.localX, 0, shelf.localZ]}
      rotation={[0, shelf.rotY ?? 0, shelf.tiltZ ?? 0]}
    >
      <mesh position={[0, 0.09, 0]} material={MAT_DARK_WOOD} receiveShadow>
        <boxGeometry args={[0.78, 0.18, 2.74]} />
      </mesh>

      <mesh
        position={[0, 2.58, 0]}
        receiveShadow
        userData={{ interactable: interact, placeable: true }}
      >
        <boxGeometry args={[0.64, 4.8, 2.5]} />
        <meshStandardMaterial map={textures.books} roughness={0.86} />
      </mesh>

      <mesh position={[0, 2.58, -1.31]} material={MAT_DARK_WOOD} castShadow>
        <boxGeometry args={[0.76, 4.98, 0.12]} />
      </mesh>
      <mesh position={[0, 2.58, 1.31]} material={MAT_DARK_WOOD} castShadow>
        <boxGeometry args={[0.76, 4.98, 0.12]} />
      </mesh>

      <mesh position={[0, 5.06, 0]} material={MAT_DARK_WOOD} castShadow>
        <boxGeometry args={[0.86, 0.18, 2.84]} />
      </mesh>
      <mesh position={[0, 5.18, 0]} material={MAT_ANTIQUE_GOLD}>
        <boxGeometry args={[0.9, 0.055, 2.9]} />
      </mesh>

      {editedOnThisShelf.map((b) => {
        if (isHoveredShelf && hoveredBookSlot?.bookKey === b.book_key) return null;
        const y = 0.18 + b.row_idx * 0.96 + 0.44;
        const z = -1.25 + (b.col_idx + 0.5) * 0.25;
        return (
          <group key={b.book_key} position={[b.side * 0.27, y, z]}>
            <mesh geometry={BOOK_SLOT_GEO} material={BOOK_EDITED_MAT} raycast={NO_RAYCAST} />
          </group>
        );
      })}

      {isHoveredShelf && hoveredBookSlot && (
        <AnimatedHoveredBook
          key={hoveredBookSlot.bookKey}
          side={hoveredBookSlot.side}
          row={hoveredBookSlot.row}
          col={hoveredBookSlot.col}
        />
      )}
    </group>
  );
}

function MezzanineGallery({ ironMat }: { ironMat: THREE.MeshStandardMaterial }) {
  const y = 5.45;
  return (
    <group position={[0, y, 0]}>
      <mesh position={[0, 0, -7.2]} material={MAT_DARK_WOOD}>
        <boxGeometry args={[CHUNK_SIZE - 0.8, 0.24, 2.2]} />
      </mesh>
      <mesh position={[0, 0, 7.2]} material={MAT_DARK_WOOD}>
        <boxGeometry args={[CHUNK_SIZE - 0.8, 0.24, 2.2]} />
      </mesh>
      <mesh position={[-7.2, 0, 0]} material={MAT_DARK_WOOD}>
        <boxGeometry args={[2.2, 0.24, CHUNK_SIZE - 5.2]} />
      </mesh>
      <mesh position={[7.2, 0, 0]} material={MAT_DARK_WOOD}>
        <boxGeometry args={[2.2, 0.24, CHUNK_SIZE - 5.2]} />
      </mesh>

      {[
        { pos: [0, 0.92, -6.15] as [number, number, number], args: [12.4, 0.06, 0.06] as [number, number, number] },
        { pos: [0, 0.92, 6.15] as [number, number, number], args: [12.4, 0.06, 0.06] as [number, number, number] },
        { pos: [-6.15, 0.92, 0] as [number, number, number], args: [0.06, 0.06, 12.4] as [number, number, number] },
        { pos: [6.15, 0.92, 0] as [number, number, number], args: [0.06, 0.06, 12.4] as [number, number, number] },
      ].map((r, i) => (
        <mesh key={i} position={r.pos} material={MAT_ANTIQUE_GOLD}>
          <boxGeometry args={r.args} />
        </mesh>
      ))}

      {[-5, -2.5, 0, 2.5, 5].map((off, i) => (
        <group key={i}>
          <mesh position={[off, 0.48, -6.15]} material={ironMat}>
            <boxGeometry args={[0.06, 0.88, 0.06]} />
          </mesh>
          <mesh position={[off, 0.48, 6.15]} material={ironMat}>
            <boxGeometry args={[0.06, 0.88, 0.06]} />
          </mesh>
          <mesh position={[-6.15, 0.48, off]} material={ironMat}>
            <boxGeometry args={[0.06, 0.88, 0.06]} />
          </mesh>
          <mesh position={[6.15, 0.48, off]} material={ironMat}>
            <boxGeometry args={[0.06, 0.88, 0.06]} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function PhysicalFloorBook({
  book,
  worldX,
  worldZ,
}: {
  book: LooseFloorBook;
  worldX: number;
  worldZ: number;
}) {
  const { camera } = useThree();
  const meshRef = useRef<THREE.Mesh>(null);
  const posRef = useRef(new THREE.Vector2(book.x, book.z));
  const velRef = useRef(new THREE.Vector2(0, 0));
  const rotRef = useRef(book.rotY);
  const angVelRef = useRef(0);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const wx = worldX + posRef.current.x;
    const wz = worldZ + posRef.current.y;

    const dx = wx - camera.position.x;
    const dz = wz - camera.position.z;
    const distSq = dx * dx + dz * dz;

    if (distSq < 0.34 && distSq > 0.0001) {
      const dist = Math.sqrt(distSq);
      const push = (0.58 - dist) * 5.2;
      velRef.current.x += (dx / dist) * push;
      velRef.current.y += (dz / dist) * push;
      angVelRef.current += (dx > 0 ? 1 : -1) * push * 1.4;
    }

    if (velRef.current.lengthSq() > 0.0004 || Math.abs(angVelRef.current) > 0.005) {
      const nextLx = posRef.current.x + velRef.current.x * dt;
      const nextLz = posRef.current.y + velRef.current.y * dt;

      if (!isWorldBlocked(worldX + nextLx, worldZ + posRef.current.y, 0.1)) {
        posRef.current.x = nextLx;
      } else {
        velRef.current.x *= -0.35;
      }
      if (!isWorldBlocked(worldX + posRef.current.x, worldZ + nextLz, 0.1)) {
        posRef.current.y = nextLz;
      } else {
        velRef.current.y *= -0.35;
      }

      rotRef.current += angVelRef.current * dt;
      const friction = Math.exp(-5.5 * dt);
      velRef.current.multiplyScalar(friction);
      angVelRef.current *= friction;

      if (meshRef.current) {
        meshRef.current.position.set(posRef.current.x, 0.028, posRef.current.y);
        meshRef.current.rotation.y = rotRef.current;
      }
    }
  });

  return (
    <mesh
      ref={meshRef}
      position={[book.x, 0.028, book.z]}
      rotation={[0, book.rotY, 0]}
      castShadow
      receiveShadow
      userData={{ placeable: true }}
    >
      <boxGeometry args={[0.26, 0.052, 0.19]} />
      <meshStandardMaterial color={book.color} roughness={0.86} />
    </mesh>
  );
}

function ArchWall({
  position,
  rotationY,
  textures,
  wallId,
  hasCobwebs,
  paintingIdx,
  hasLowBeam = false,
}: {
  position: [number, number, number];
  rotationY: number;
  textures: DreamTextures;
  wallId: string;
  hasCobwebs: boolean;
  paintingIdx: number;
  hasLowBeam?: boolean;
}) {
  const sconceOff = useVeyluneStore((s) => Boolean(s.extinguishedLights?.[wallId]));
  const interact = useMemo(
    () => ({
      type: 'light' as const,
      id: wallId,
      label: sconceOff ? 'Light wall sconce' : 'Extinguish wall sconce',
    }),
    [wallId, sconceOff]
  );

  const paintingTex = textures.paintings[paintingIdx % textures.paintings.length];
  const paintingTex2 = textures.paintings[(paintingIdx + 2) % textures.paintings.length];

  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      {[-5.8, 5.8].map((x) => (
        <group key={x} position={[x, 0, 0]}>
          <mesh position={[0, WALL_HEIGHT / 2, 0]} receiveShadow userData={{ placeable: true }}>
            <boxGeometry args={[6.4, WALL_HEIGHT, 0.48]} />
            <meshStandardMaterial
              map={textures.wall}
              bumpMap={textures.surfaceBump}
              bumpScale={0.03}
              roughness={0.88}
            />
          </mesh>
          <group position={[0, 2.65, 0.3]}>
            <mesh userData={{ interactable: interact }} material={MAT_ANTIQUE_GOLD}>
              <boxGeometry args={[0.14, 0.36, 0.08]} />
            </mesh>
            <mesh
              position={[0, 0.08, 0.12]}
              material={MAT_IVORY_WAX}
              userData={{ interactable: interact }}
            >
              <cylinderGeometry args={[0.025, 0.028, 0.16, 8]} />
            </mesh>
            <AnimatedCandleFlame isLit={!sconceOff} position={[0, 0.17, 0.12]} scale={0.8} />
          </group>
        </group>
      ))}

      {/* Framed moody paintings hanging on both archway piers */}
      <group position={[-4.55, 3.0, 0.28]}>
        <mesh material={MAT_ANTIQUE_GOLD}>
          <boxGeometry args={[1.48, 1.88, 0.07]} />
        </mesh>
        <mesh position={[0, 0, 0.04]}>
          <planeGeometry args={[1.28, 1.66]} />
          <meshStandardMaterial map={paintingTex} roughness={0.78} />
        </mesh>
      </group>
      <group position={[4.55, 3.0, 0.28]}>
        <mesh material={MAT_ANTIQUE_GOLD}>
          <boxGeometry args={[1.48, 1.88, 0.07]} />
        </mesh>
        <mesh position={[0, 0, 0.04]}>
          <planeGeometry args={[1.28, 1.66]} />
          <meshStandardMaterial map={paintingTex2} roughness={0.78} />
        </mesh>
      </group>

      {[-2.58, 2.58].map((jx) => (
        <mesh
          key={jx}
          position={[jx, (WALL_HEIGHT - 3.1) / 2, 0]}
          material={MAT_DARK_WOOD}
          castShadow
        >
          <boxGeometry args={[0.18, WALL_HEIGHT - 3.1, 0.6]} />
        </mesh>
      ))}
      <mesh position={[0, WALL_HEIGHT - 1.55, 0]}>
        <boxGeometry args={[5.4, 3.1, 0.5]} />
        <meshStandardMaterial map={textures.wall} roughness={0.88} />
      </mesh>
      <mesh position={[0, WALL_HEIGHT - 3.12, 0]} material={MAT_ANTIQUE_GOLD}>
        <boxGeometry args={[5.55, 0.12, 0.62]} />
      </mesh>

      {hasLowBeam && (
        <group position={[0, 1.67, 0]}>
          <mesh material={MAT_DARK_WOOD} castShadow receiveShadow userData={{ placeable: true }}>
            <boxGeometry args={[5.32, 0.82, 0.64]} />
          </mesh>
          <mesh position={[0, -0.39, 0]} material={MAT_ANTIQUE_GOLD}>
            <boxGeometry args={[5.34, 0.04, 0.66]} />
          </mesh>
        </group>
      )}

      {hasCobwebs && textures.cobweb && (
        <>
          <mesh position={[-1.95, WALL_HEIGHT - 3.65, 0.32]} raycast={NO_RAYCAST}>
            <planeGeometry args={[1.15, 1.15]} />
            <meshBasicMaterial
              map={textures.cobweb}
              transparent
              opacity={0.48}
              side={THREE.DoubleSide}
              depthWrite={false}
            />
          </mesh>
          <mesh position={[1.95, WALL_HEIGHT - 3.65, 0.32]} scale={[-1, 1, 1]} raycast={NO_RAYCAST}>
            <planeGeometry args={[1.15, 1.15]} />
            <meshBasicMaterial
              map={textures.cobweb}
              transparent
              opacity={0.42}
              side={THREE.DoubleSide}
              depthWrite={false}
            />
          </mesh>
        </>
      )}
    </group>
  );
}

function GlassDebrisField({ patches }: { patches: GlassPatch[] }) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const totalShards = useMemo(
    () => patches.reduce((sum, p) => sum + p.shards.length, 0),
    [patches]
  );

  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh || totalShards === 0) return;
    const dummy = new THREE.Object3D();
    let idx = 0;
    for (const patch of patches) {
      for (const s of patch.shards) {
        dummy.position.set(patch.x + s.dx, 0.018, patch.z + s.dz);
        dummy.rotation.set(0, s.rotY, 0);
        dummy.scale.set(s.scaleX, 1, s.scaleZ);
        dummy.updateMatrix();
        mesh.setMatrixAt(idx++, dummy.matrix);
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
  }, [patches, totalShards]);

  if (totalShards === 0) return null;

  return (
    <instancedMesh
      ref={meshRef}
      args={[GLASS_SHARD_GEO, MAT_CRYSTAL, totalShards]}
      raycast={NO_RAYCAST}
    />
  );
}

const ChunkModule = memo(function ChunkModule({
  layout,
  textures,
  woodMat,
  ironMat,
}: {
  layout: ChunkLayout;
  textures: DreamTextures;
  woodMat: THREE.MeshStandardMaterial;
  ironMat: THREE.MeshStandardMaterial;
}) {
  const {
    cx,
    cz,
    worldX,
    worldZ,
    archetype,
    hasNorthArch = false,
    hasWestArch = false,
    hasLowNorthBeam = false,
    hasLowWestBeam = false,
    hasChandelier = false,
    hasBalcony = false,
    hasCobwebs = false,
    northPaintingIdx = 0,
    westPaintingIdx = 1,
    desks = [],
    chairs = [],
    shelves = [],
    candelabras = [],
    bookStacks = [],
    looseBooks = [],
    rubble = [],
    chains = [],
    skulls = [],
    woodZones = [],
    glassPatches = [],
  } = layout;

  const key = `${cx}_${cz}`;

  return (
    <group position={[worldX, 0, worldZ]}>
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0, 0]}
        receiveShadow
        userData={{ placeable: true }}
      >
        <planeGeometry args={[CHUNK_SIZE, CHUNK_SIZE]} />
        <meshStandardMaterial
          map={textures.floor}
          roughnessMap={textures.floorRoughness}
          bumpMap={textures.surfaceBump}
          bumpScale={0.025}
          roughness={0.82}
          metalness={0.08}
        />
      </mesh>

      {woodZones.map((wz, i) => (
        <mesh
          key={`wood_${i}`}
          rotation={[-Math.PI / 2, 0, 0]}
          position={[wz.x, 0.006, wz.z]}
          material={woodMat}
          receiveShadow
          userData={{ placeable: true }}
        >
          <planeGeometry args={[wz.width, wz.depth]} />
        </mesh>
      ))}

      {(archetype === 'whisper_gallery' || archetype === 'grand_nave') && (
        <mesh
          rotation={[-Math.PI / 2, 0, 0]}
          position={[0, 0.01, 0]}
          receiveShadow
          userData={{ placeable: true }}
        >
          <planeGeometry args={[3.4, CHUNK_SIZE - 0.1]} />
          <meshStandardMaterial map={textures.rug} roughness={0.95} />
        </mesh>
      )}

      <GlassDebrisField patches={glassPatches} />

      <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, WALL_HEIGHT, 0]}>
        <planeGeometry args={[CHUNK_SIZE, CHUNK_SIZE]} />
        <meshStandardMaterial map={textures.ceiling} roughness={0.92} />
      </mesh>
      <mesh position={[0, WALL_HEIGHT - 0.22, 0]} material={MAT_DARK_WOOD}>
        <boxGeometry args={[CHUNK_SIZE, 0.4, 0.3]} />
      </mesh>
      <mesh position={[0, WALL_HEIGHT - 0.22, 0]} material={MAT_DARK_WOOD}>
        <boxGeometry args={[0.3, 0.4, CHUNK_SIZE]} />
      </mesh>

      {hasBalcony && <MezzanineGallery ironMat={ironMat} />}

      {hasChandelier && (
        <GrandChandelier lightId={`${key}_chandelier`} y={WALL_HEIGHT - 3.55} ironMat={ironMat} />
      )}

      {hasNorthArch && (
        <ArchWall
          position={[0, 0, -CHUNK_SIZE / 2]}
          rotationY={0}
          textures={textures}
          wallId={`${key}_sconce_n`}
          hasCobwebs={hasCobwebs}
          paintingIdx={northPaintingIdx}
          hasLowBeam={hasLowNorthBeam}
        />
      )}
      {hasWestArch && (
        <ArchWall
          position={[-CHUNK_SIZE / 2, 0, 0]}
          rotationY={Math.PI / 2}
          textures={textures}
          wallId={`${key}_sconce_w`}
          hasCobwebs={hasCobwebs}
          paintingIdx={westPaintingIdx}
          hasLowBeam={hasLowWestBeam}
        />
      )}

      {[-7.45, 7.45].map((px) =>
        [-7.45, 7.45].map((pz) => (
          <group key={`${px}_${pz}`} position={[px, 0, pz]}>
            <mesh
              position={[0, WALL_HEIGHT / 2, 0]}
              castShadow
              receiveShadow
              userData={{ placeable: true }}
            >
              <boxGeometry args={[1.38, WALL_HEIGHT, 1.38]} />
              <meshStandardMaterial
                map={textures.pillar}
                bumpMap={textures.surfaceBump}
                bumpScale={0.03}
                roughness={0.82}
              />
            </mesh>
            <mesh position={[0, 0.24, 0]} material={MAT_ANTIQUE_GOLD}>
              <boxGeometry args={[1.6, 0.48, 1.6]} />
            </mesh>
            <mesh position={[0, WALL_HEIGHT - 0.28, 0]} material={MAT_ANTIQUE_GOLD}>
              <boxGeometry args={[1.6, 0.48, 1.6]} />
            </mesh>
          </group>
        ))
      )}

      {chains.map((ch, i) => (
        <DrapedIronChain key={`chain_${i}`} chain={ch} ironMat={ironMat} />
      ))}

      {skulls.map((sk, i) => (
        <SkullProp key={`skull_${i}`} skull={sk} />
      ))}

      {rubble.map((r, i) => (
        <mesh
          key={`rub_${i}`}
          position={[r.x, r.scale * 0.45, r.z]}
          rotation={[r.rotY * 0.4, r.rotY, r.rotY * 0.2]}
          material={MAT_STONE_RUBBLE}
          castShadow
        >
          <dodecahedronGeometry args={[r.scale, 0]} />
        </mesh>
      ))}

      {desks.map((d) => (
        <InteractiveDesk
          key={d.id}
          desk={d}
          textures={textures}
          woodMat={woodMat}
          ironMat={ironMat}
        />
      ))}
      {chairs.map((c) => (
        <InteractiveChair key={c.id} chair={c} />
      ))}
      {shelves.map((s) => (
        <InteractiveBookshelf key={s.id} shelf={s} textures={textures} cx={cx} cz={cz} />
      ))}
      {candelabras.map((c) => (
        <InteractiveCandelabra key={c.id} lightId={c.id} x={c.x} z={c.z} ironMat={ironMat} />
      ))}

      {bookStacks.map((s, i) => (
        <group key={i} position={[s.x, 0, s.z]} rotation={[0, s.rotY, 0]}>
          {Array.from({ length: s.count }).map((_, bi) => (
            <mesh
              key={bi}
              position={[0, 0.03 + bi * 0.056, 0]}
              rotation={[0, ((bi % 3) - 1) * 0.2, 0]}
              castShadow
              userData={{ placeable: true }}
            >
              <boxGeometry args={[0.28, 0.054, 0.2]} />
              <meshStandardMaterial
                color={STACK_COLORS[bi % STACK_COLORS.length]}
                roughness={0.86}
              />
            </mesh>
          ))}
        </group>
      ))}

      {looseBooks.map((lb) => (
        <PhysicalFloorBook key={lb.id} book={lb} worldX={worldX} worldZ={worldZ} />
      ))}
    </group>
  );
});

function ActiveRoomLightingAndMysteries() {
  const [cx, cz] = useVeyluneStore((s) => s.currentChunk);
  const extinguished = useVeyluneStore((s) => s.extinguishedLights ?? {});
  const seatedChair = useVeyluneStore((s) => s.seatedChair);
  const candleLit = useVeyluneStore((s) => s.candleLit);
  const unlockSecretLetter = useVeyluneStore((s) => s.unlockSecretLetter);

  const chandelierLight = useRef<THREE.PointLight>(null);
  const accentLight = useRef<THREE.PointLight>(null);
  const quietSitSeconds = useRef(0);

  const layout = useMemo(() => getChunkLayout(cx, cz), [cx, cz]);
  const key = `${cx}_${cz}`;

  const chandelierOn = layout.hasChandelier && !extinguished[`${key}_chandelier`];
  const firstDesk = layout.desks?.[0];
  const firstCandelabra = layout.candelabras?.[0];
  const deskOn = firstDesk ? !extinguished[`${firstDesk.id}_candles`] : false;
  const candOn = firstCandelabra ? !extinguished[firstCandelabra.id] : false;

  // Secret Task 1 (Unguided): Snuff out every flame in a room
  useEffect(() => {
    if (!layout.roomLightIds || layout.roomLightIds.length === 0) return;
    const allOut = layout.roomLightIds.every((id) => Boolean(extinguished[id]));
    if (allOut) {
      unlockSecretLetter(createDarknessVigilLetter(cx, cz));
    }
  }, [extinguished, layout, cx, cz, unlockSecretLetter]);

  useFrame(({ clock }, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = clock.getElapsedTime();
    const ease = 1 - Math.exp(-8 * dt);

    // Secret Task 2 (Unguided): Sit in any chair with lantern lowered for 6s
    if (seatedChair && !candleLit) {
      quietSitSeconds.current += dt;
      if (quietSitSeconds.current >= 6.0) {
        quietSitSeconds.current = -999;
        unlockSecretLetter(
          createSilentSeatLetter(
            seatedChair.lookAt[0] * 0.45 + seatedChair.seatPos[0] * 0.55,
            1.32,
            seatedChair.lookAt[1] * 0.45 + seatedChair.seatPos[2] * 0.55,
            cx,
            cz
          )
        );
      }
    } else {
      quietSitSeconds.current = 0;
    }

    if (chandelierLight.current) {
      chandelierLight.current.position.set(layout.worldX, WALL_HEIGHT - 3.2, layout.worldZ);
      const target = chandelierOn ? 14.0 * sampleCandleFlicker(t, 0.4) : 0;
      chandelierLight.current.intensity = THREE.MathUtils.lerp(
        chandelierLight.current.intensity,
        target,
        ease
      );
    }

    if (accentLight.current) {
      if (firstDesk && deskOn) {
        accentLight.current.position.set(
          layout.worldX + firstDesk.localX + 0.65,
          1.42,
          layout.worldZ + firstDesk.localZ - 0.15
        );
        accentLight.current.intensity = THREE.MathUtils.lerp(
          accentLight.current.intensity,
          4.4 * sampleCandleFlicker(t, 2.7),
          ease
        );
      } else if (firstCandelabra && candOn) {
        accentLight.current.position.set(
          layout.worldX + firstCandelabra.x,
          2.25,
          layout.worldZ + firstCandelabra.z
        );
        accentLight.current.intensity = THREE.MathUtils.lerp(
          accentLight.current.intensity,
          3.8 * sampleCandleFlicker(t, 4.1),
          ease
        );
      } else {
        accentLight.current.intensity = THREE.MathUtils.lerp(
          accentLight.current.intensity,
          0,
          ease
        );
      }
    }
  });

  return (
    <>
      <pointLight ref={chandelierLight} color="#cca252" intensity={0} distance={22} decay={2} />
      <pointLight ref={accentLight} color="#d19d48" intensity={0} distance={13} decay={2} />
    </>
  );
}

export function InfiniteLibrary() {
  const [playerCx, playerCz] = useVeyluneStore((s) => s.currentChunk);
  const textures = useMemo(() => getDreamTextures(), []);

  const woodMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        map: textures.wood,
        bumpMap: textures.surfaceBump,
        bumpScale: 0.015,
        roughness: 0.58,
      }),
    [textures]
  );

  const ironMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        map: textures.rustIron,
        color: '#25232b',
        metalness: 0.7,
        roughness: 0.56,
      }),
    [textures]
  );

  const [loadedKeys, setLoadedKeys] = useState<string[]>(() => ['0_0']);

  useEffect(() => {
    const desired: Array<{ key: string; dist: number }> = [];
    for (let dx = -RENDER_RADIUS; dx <= RENDER_RADIUS; dx++) {
      for (let dz = -RENDER_RADIUS; dz <= RENDER_RADIUS; dz++) {
        desired.push({
          key: `${playerCx + dx}_${playerCz + dz}`,
          dist: Math.abs(dx) + Math.abs(dz),
        });
      }
    }
    desired.sort((a, b) => a.dist - b.dist);
    const desiredSet = new Set(desired.map((d) => d.key));

    const centerKey = `${playerCx}_${playerCz}`;
    setLoadedKeys((prev) => {
      const kept = prev.filter((k) => desiredSet.has(k));
      if (!kept.includes(centerKey)) kept.unshift(centerKey);
      return kept;
    });

    const timer = window.setInterval(() => {
      setLoadedKeys((prev) => {
        const nextMissing = desired.find((d) => !prev.includes(d.key));
        if (!nextMissing) {
          window.clearInterval(timer);
          return prev;
        }
        return [...prev, nextMissing.key];
      });
    }, 125);

    return () => window.clearInterval(timer);
  }, [playerCx, playerCz]);

  const layouts = useMemo(
    () =>
      loadedKeys.map((k) => {
        const [cx, cz] = k.split('_').map(Number);
        return getChunkLayout(cx, cz);
      }),
    [loadedKeys]
  );

  return (
    <group>
      <ambientLight intensity={0.055} color="#584b70" />
      <hemisphereLight args={['#342647', '#08060b', 0.12]} />

      <ActiveRoomLightingAndMysteries />

      {layouts.map((layout) => (
        <ChunkModule
          key={`${layout.cx}_${layout.cz}`}
          layout={layout}
          textures={textures}
          woodMat={woodMat}
          ironMat={ironMat}
        />
      ))}
    </group>
  );
}
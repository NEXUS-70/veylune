import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { Letter } from '../lib/supabase';

interface FloatingLetterProps {
  letter: Letter;
  isHovered: boolean;
}

let parchmentTexCache: THREE.CanvasTexture | null = null;
let sharedLetterPageGeo: THREE.BoxGeometry | null = null;
let sharedLetterSealGeo: THREE.CylinderGeometry | null = null;
let sharedLetterMatDefault: THREE.MeshStandardMaterial | null = null;
let sharedLetterMatHovered: THREE.MeshStandardMaterial | null = null;
let sharedLetterSealMat: THREE.MeshStandardMaterial | null = null;

function getParchmentTexture(): THREE.CanvasTexture {
  if (parchmentTexCache) return parchmentTexCache;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 340;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#e8dec9';
  ctx.fillRect(0, 0, 256, 340);

  const grad = ctx.createRadialGradient(128, 170, 50, 128, 170, 200);
  grad.addColorStop(0, 'rgba(255,252,244,0.12)');
  grad.addColorStop(1, 'rgba(20,14,26,0.34)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 340);

  // Subtle ink lines
  ctx.strokeStyle = 'rgba(26, 20, 32, 0.45)';
  ctx.lineWidth = 2;
  for (let y = 44; y < 220; y += 22) {
    const lineEnd = 172 + ((y * 37) % 46);
    ctx.beginPath();
    ctx.moveTo(32, y);
    ctx.lineTo(lineEnd, y + (y % 4 === 0 ? 1 : -1));
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  parchmentTexCache = tex;
  return tex;
}

export function FloatingLetter({ letter, isHovered }: FloatingLetterProps) {
  const groupRef = useRef<THREE.Group>(null);
  const phase = useRef((letter.pos_x * 3.1 + letter.pos_z * 1.7) % (Math.PI * 2));
  const assets = useMemo(() => {
    const parchmentMap = getParchmentTexture();
    if (!sharedLetterPageGeo) sharedLetterPageGeo = new THREE.BoxGeometry(0.3, 0.4, 0.012);
    if (!sharedLetterSealGeo) sharedLetterSealGeo = new THREE.CylinderGeometry(0.032, 0.032, 0.008, 16);
    if (!sharedLetterMatDefault) {
      sharedLetterMatDefault = new THREE.MeshStandardMaterial({
        map: parchmentMap,
        emissive: '#574520',
        emissiveIntensity: 0.16,
        roughness: 0.8,
      });
    }
    if (!sharedLetterMatHovered) {
      sharedLetterMatHovered = new THREE.MeshStandardMaterial({
        map: parchmentMap,
        emissive: '#b89546',
        emissiveIntensity: 0.6,
        roughness: 0.8,
      });
    }
    if (!sharedLetterSealMat) {
      sharedLetterSealMat = new THREE.MeshStandardMaterial({ color: '#2e1b3d', roughness: 0.45 });
    }
    return {
      pageGeo: sharedLetterPageGeo,
      sealGeo: sharedLetterSealGeo,
      pageMat: isHovered ? sharedLetterMatHovered : sharedLetterMatDefault,
      sealMat: sharedLetterSealMat,
    };
  }, [isHovered]);

  useFrame(({ clock }) => {
    if (!groupRef.current) return;
    if (letter.placement_type === 'floating') {
      const bob = Math.sin(clock.getElapsedTime() * 1.3 + phase.current) * 0.06;
      groupRef.current.position.y = letter.pos_y + bob;
    }
  });

  return (
    <group
      ref={groupRef}
      position={[letter.pos_x, letter.pos_y, letter.pos_z]}
      rotation={[letter.rot_x, letter.rot_y, letter.rot_z]}
      userData={{ letterId: letter.id }}
    >
      <mesh
        geometry={assets.pageGeo}
        material={assets.pageMat}
        userData={{ letterId: letter.id }}
      />

      {/* Dark-purple & antique-gold wax seal */}
      <mesh
        position={[0, -0.105, 0.009]}
        rotation={[Math.PI / 2, 0, 0]}
        geometry={assets.sealGeo}
        material={assets.sealMat}
        userData={{ letterId: letter.id }}
      />
    </group>
  );
}
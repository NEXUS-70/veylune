import { useMemo } from 'react';
import { Sparkles } from '@react-three/drei';

const BOOK_COLORS = ['#6b1d28', '#1c4a3e', '#b58d47', '#3b2b4a', '#8c3b2b', '#264653'];

function Bookshelf({
  position,
  rotation = [0, 0, 0],
}: {
  position: [number, number, number];
  rotation?: [number, number, number];
}) {
  const books = useMemo(() => {
    const items: Array<{ x: number; y: number; h: number; w: number; color: string }> = [];
    for (let row = 0; row < 5; row++) {
      let cursor = -1.25;
      let idx = row * 17;
      while (cursor < 1.15) {
        const w = 0.08 + ((idx * 37) % 10) * 0.008;
        const h = 0.42 + ((idx * 53) % 10) * 0.018;
        items.push({
          x: cursor + w / 2,
          y: 0.45 + row * 0.72 + h / 2,
          h,
          w,
          color: BOOK_COLORS[idx % BOOK_COLORS.length],
        });
        cursor += w + 0.015;
        idx++;
      }
    }
    return items;
  }, []);

  return (
    <group position={position} rotation={rotation}>
      {/* Frame back */}
      <mesh position={[0, 2.2, -0.22]} userData={{ placeable: true }}>
        <boxGeometry args={[2.8, 4.4, 0.08]} />
        <meshStandardMaterial color="#24150e" roughness={0.85} />
      </mesh>
      {/* Side pillars */}
      <mesh position={[-1.38, 2.2, 0]} userData={{ placeable: true }}>
        <boxGeometry args={[0.12, 4.4, 0.52]} />
        <meshStandardMaterial color="#301c12" roughness={0.8} />
      </mesh>
      <mesh position={[1.38, 2.2, 0]} userData={{ placeable: true }}>
        <boxGeometry args={[0.12, 4.4, 0.52]} />
        <meshStandardMaterial color="#301c12" roughness={0.8} />
      </mesh>
      {/* Crown gold trim */}
      <mesh position={[0, 4.44, 0.02]}>
        <boxGeometry args={[2.92, 0.12, 0.58]} />
        <meshStandardMaterial color="#c29b4d" metalness={0.55} roughness={0.35} />
      </mesh>
      {/* Shelves */}
      {[0.38, 1.1, 1.82, 2.54, 3.26, 3.98].map((y, i) => (
        <mesh key={i} position={[0, y, 0]} userData={{ placeable: true }}>
          <boxGeometry args={[2.7, 0.07, 0.48]} />
          <meshStandardMaterial color="#382216" roughness={0.75} />
        </mesh>
      ))}
      {/* Books */}
      {books.map((b, i) => (
        <mesh key={i} position={[b.x, b.y, -0.02]}>
          <boxGeometry args={[b.w, b.h, 0.3]} />
          <meshStandardMaterial color={b.color} roughness={0.85} />
        </mesh>
      ))}
    </group>
  );
}

function ReadingDesk({ position }: { position: [number, number, number] }) {
  return (
    <group position={position}>
      {/* Tabletop (placeable) */}
      <mesh position={[0, 0.82, 0]} receiveShadow userData={{ placeable: true }}>
        <boxGeometry args={[2.2, 0.09, 1.2]} />
        <meshStandardMaterial color="#3b2316" roughness={0.6} />
      </mesh>
      {/* Gold edge inlay */}
      <mesh position={[0, 0.77, 0]}>
        <boxGeometry args={[2.24, 0.03, 1.24]} />
        <meshStandardMaterial color="#b89146" metalness={0.6} roughness={0.35} />
      </mesh>
      {/* Legs */}
      {[
        [-0.95, 0.39, -0.48],
        [0.95, 0.39, -0.48],
        [-0.95, 0.39, 0.48],
        [0.95, 0.39, 0.48],
      ].map(([x, y, z], i) => (
        <mesh key={i} position={[x, y, z]}>
          <boxGeometry args={[0.1, 0.78, 0.1]} />
          <meshStandardMaterial color="#2a180f" roughness={0.8} />
        </mesh>
      ))}
      {/* Emerald banker lamp */}
      <group position={[0.72, 0.865, -0.32]}>
        <mesh position={[0, 0.03, 0]}>
          <cylinderGeometry args={[0.1, 0.12, 0.06, 16]} />
          <meshStandardMaterial color="#c29b4d" metalness={0.7} roughness={0.3} />
        </mesh>
        <mesh position={[0, 0.19, 0]}>
          <cylinderGeometry args={[0.02, 0.02, 0.3, 12]} />
          <meshStandardMaterial color="#c29b4d" metalness={0.7} roughness={0.3} />
        </mesh>
        <mesh position={[0, 0.34, 0]}>
          <boxGeometry args={[0.26, 0.11, 0.14]} />
          <meshStandardMaterial
            color="#1b6b50"
            emissive="#1e825d"
            emissiveIntensity={0.6}
            roughness={0.3}
          />
        </mesh>
        <pointLight position={[0, 0.25, 0.05]} color="#ffbe73" intensity={3.2} distance={6.5} decay={2} />
      </group>
    </group>
  );
}

export function StarterHall() {
  return (
    <group>
      {/* Ambient & moonlit fill */}
      <ambientLight intensity={0.32} color="#c7d5e8" />
      <hemisphereLight args={['#7ba3c7', '#261710', 0.45]} />
      <pointLight position={[0, 6.2, 0]} color="#ffd296" intensity={18} distance={24} decay={1.6} />

      {/* Floor */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow userData={{ placeable: true }}>
        <planeGeometry args={[20, 20]} />
        <meshStandardMaterial color="#231610" roughness={0.82} />
      </mesh>

      {/* Burgundy center rug */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.008, -0.5]} userData={{ placeable: true }}>
        <planeGeometry args={[10.5, 9]} />
        <meshStandardMaterial color="#4c1824" roughness={0.95} />
      </mesh>

      {/* Ceiling */}
      <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 7.5, 0]}>
        <planeGeometry args={[20, 20]} />
        <meshStandardMaterial color="#0e1b18" roughness={0.9} />
      </mesh>

      {/* Four emerald walls */}
      <mesh position={[0, 3.75, -10]} userData={{ placeable: true }}>
        <planeGeometry args={[20, 7.5]} />
        <meshStandardMaterial color="#122b26" roughness={0.88} />
      </mesh>
      <mesh position={[0, 3.75, 10]} rotation={[0, Math.PI, 0]} userData={{ placeable: true }}>
        <planeGeometry args={[20, 7.5]} />
        <meshStandardMaterial color="#122b26" roughness={0.88} />
      </mesh>
      <mesh position={[-10, 3.75, 0]} rotation={[0, Math.PI / 2, 0]} userData={{ placeable: true }}>
        <planeGeometry args={[20, 7.5]} />
        <meshStandardMaterial color="#102622" roughness={0.88} />
      </mesh>
      <mesh position={[10, 3.75, 0]} rotation={[0, -Math.PI / 2, 0]} userData={{ placeable: true }}>
        <planeGeometry args={[20, 7.5]} />
        <meshStandardMaterial color="#102622" roughness={0.88} />
      </mesh>

      {/* Three moonlit tall windows on north wall */}
      {[-4.5, 0, 4.5].map((x, i) => (
        <group key={i} position={[x, 4.1, -9.92]}>
          <mesh>
            <planeGeometry args={[2.1, 4.4]} />
            <meshStandardMaterial
              color="#9bc4f2"
              emissive="#87b6eb"
              emissiveIntensity={1.4}
              roughness={0.2}
            />
          </mesh>
          <pointLight position={[0, -0.3, 1.4]} color="#8ebcf0" intensity={4} distance={10} decay={2} />
        </group>
      ))}

      {/* Bookshelves lining west & east walls */}
      {[-6.4, -3.2, 0, 3.2, 6.4].map((z, i) => (
        <group key={i}>
          <Bookshelf position={[-9.65, 0, z]} rotation={[0, Math.PI / 2, 0]} />
          <Bookshelf position={[9.65, 0, z]} rotation={[0, -Math.PI / 2, 0]} />
        </group>
      ))}

      {/* Two central reading desks */}
      <ReadingDesk position={[-3.2, 0, -1.5]} />
      <ReadingDesk position={[3.2, 0, -1.5]} />

      {/* Dreamlike floating dust motes */}
      <Sparkles count={90} scale={[17, 6.2, 17]} position={[0, 3.2, 0]} size={1.8} speed={0.2} color="#f5d9a6" opacity={0.45} />
    </group>
  );
}
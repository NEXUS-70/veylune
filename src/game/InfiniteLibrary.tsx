import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import {
  CHUNK_SIZE,
  WALL_HEIGHT,
  getChunkLayout,
  isWorldBlocked,
  type ChunkLayout,
  type DrawerItemKind,
  type GlassPatch,
  type ShelfPlacement,
} from '../lib/world';
import { createDarknessVigilLetter, createSilentSeatLetter } from '../lib/lore';
import {
  WELL_HALF_EXTENT,
  buildRectsExcludingHoles,
  getRoomVerticalFeatures,
  getStreamedRoomKeys,
} from '../lib/stairs';
import { getFloorProfile, isStandingLightOffByFloorRule } from '../lib/floorProfile';
import { getEchoRoomAt, getSeventhFloorLandmark } from '../lib/landmarks';
import { getDreamTextures } from './textures';
import { getSharedFlameGeometry, getSharedWorldFlameMaterial, sampleCandleFlicker } from './FlameShader';
import { GeoCollector, normalizeForMerge } from './geometryUtils';
import { useVeyluneStore, type HoveredInteractable } from '../store/useVeyluneStore';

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
const MAT_BOOK_COLORED = new THREE.MeshStandardMaterial({
  color: '#ffffff',
  roughness: 0.86,
});
const MAT_LIGHT_HIT = new THREE.MeshBasicMaterial({
  transparent: true,
  opacity: 0,
  depthWrite: false,
  visible: false,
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

// Shared primitive geometries (normalized once for merging)
const N_BOX = normalizeForMerge(new THREE.BoxGeometry(1, 1, 1));
const N_PLANE = normalizeForMerge(new THREE.PlaneGeometry(1, 1));
const N_CIRCLE = normalizeForMerge(new THREE.CircleGeometry(1, 12));
const N_OCT = normalizeForMerge(new THREE.OctahedronGeometry(1, 0));
const N_SCONCE_WAX = normalizeForMerge(new THREE.CylinderGeometry(0.025, 0.028, 0.16, 8));
const N_DESK_WAX_SHORT = normalizeForMerge(new THREE.CylinderGeometry(0.024, 0.028, 0.14, 8));
const N_DESK_WAX_MID = normalizeForMerge(new THREE.CylinderGeometry(0.024, 0.028, 0.18, 8));
const N_DESK_WAX_TALL = normalizeForMerge(new THREE.CylinderGeometry(0.024, 0.028, 0.23, 8));
const N_DESK_INKWELL = normalizeForMerge(new THREE.CylinderGeometry(0.032, 0.04, 0.07, 8));
const N_DESK_INKWELL_CAP = normalizeForMerge(new THREE.ConeGeometry(0.013, 0.26, 6));
const N_DESK_PLATE = normalizeForMerge(new THREE.CylinderGeometry(0.16, 0.18, 0.024, 12));
const N_SKULL_WAX = normalizeForMerge(new THREE.CylinderGeometry(0.022, 0.028, 0.14, 8));

// Instancing geometries (built once)
const BOOKSHELF_BOOKS_GEO = new THREE.BoxGeometry(0.64, 4.8, 2.5);
const BOOK_STACK_GEO = new THREE.BoxGeometry(0.28, 0.054, 0.2);
const LOOSE_BOOK_GEO = new THREE.BoxGeometry(0.26, 0.052, 0.19);
const CHAIN_LINK_GEO = new THREE.TorusGeometry(0.14, 0.032, 5, 8);
const RUBBLE_GEO = new THREE.DodecahedronGeometry(1, 0);
const LIGHT_HIT_GEO = new THREE.CylinderGeometry(1, 1, 1, 8);

const SHELF_WOOD_GEO = (() => {
  const c = new GeoCollector();
  c.addTRS(N_BOX, 0, 0.09, 0, 0, 0, 0, 0.78, 0.18, 2.74);
  c.addTRS(N_BOX, 0, 2.58, -1.31, 0, 0, 0, 0.76, 4.98, 0.12);
  c.addTRS(N_BOX, 0, 2.58, 1.31, 0, 0, 0, 0.76, 4.98, 0.12);
  c.addTRS(N_BOX, 0, 5.06, 0, 0, 0, 0, 0.86, 0.18, 2.84);
  return c.build()!;
})();

const SHELF_GOLD_GEO = (() => {
  const g = new THREE.BoxGeometry(0.9, 0.055, 2.9);
  g.translate(0, 5.18, 0);
  return g;
})();

const CHAIR_GEOS = (() => {
  const wood = new GeoCollector();
  const gold = new GeoCollector();
  const velvet = new GeoCollector();
  const deepPlum = new GeoCollector();

  const legGeo = normalizeForMerge(new THREE.CylinderGeometry(0.036, 0.024, 0.44, 8));
  const footGeo = normalizeForMerge(new THREE.SphereGeometry(0.032, 8, 6));
  const rollGeo = normalizeForMerge(new THREE.CylinderGeometry(0.065, 0.065, 0.68, 10));
  const btnGeo = normalizeForMerge(new THREE.SphereGeometry(0.014, 6, 6));
  const archGeo = normalizeForMerge(
    new THREE.CylinderGeometry(0.38, 0.38, 0.11, 14, 1, false, -Math.PI / 2, Math.PI)
  );
  const finialGeo = normalizeForMerge(new THREE.OctahedronGeometry(0.045, 0));
  const armGeo = normalizeForMerge(new THREE.CylinderGeometry(0.068, 0.068, 0.62, 10));
  const armPostGeo = normalizeForMerge(new THREE.CylinderGeometry(0.032, 0.038, 0.26, 8));
  const armFinialGeo = normalizeForMerge(new THREE.SphereGeometry(0.025, 6, 6));

  for (const [x, z] of [
    [-0.31, -0.29],
    [0.31, -0.29],
    [-0.31, 0.29],
    [0.31, 0.29],
  ]) {
    wood.addTRS(legGeo, x, 0.22, z);
    gold.addTRS(footGeo, x, 0.025, z);
  }

  wood.addTRS(N_BOX, 0, 0.42, 0, 0, 0, 0, 0.74, 0.09, 0.7);
  gold.addTRS(N_BOX, 0, 0.385, 0.352, 0, 0, 0, 0.68, 0.018, 0.012);
  velvet.addTRS(N_BOX, 0, 0.51, 0.02, 0, 0, 0, 0.68, 0.13, 0.64);
  velvet.addTRS(rollGeo, 0, 0.51, 0.33, 0, 0, Math.PI / 2);

  const backMatrix = new THREE.Matrix4().compose(
    new THREE.Vector3(0, 1.02, -0.3),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.1, 0, 0)),
    new THREE.Vector3(1, 1, 1)
  );
  wood.addTRS(N_BOX, 0, 0, 0, 0, 0, 0, 0.76, 1.02, 0.1, backMatrix);
  velvet.addTRS(N_BOX, 0, 0.01, 0.04, 0, 0, 0, 0.64, 0.9, 0.08, backMatrix);
  for (const [bx, by] of [
    [-0.16, 0.2],
    [0.16, 0.2],
    [0, 0.02],
    [-0.16, -0.16],
    [0.16, -0.16],
  ]) {
    gold.addTRS(btnGeo, bx, by, 0.085, 0, 0, 0, 1, 1, 1, backMatrix);
  }
  wood.addTRS(archGeo, 0, 0.52, 0, Math.PI / 2, 0, 0, 1, 1, 1, backMatrix);
  gold.addTRS(finialGeo, 0, 0.58, 0.04, 0, 0, 0, 1, 1, 1, backMatrix);
  for (const sx of [-0.36, 0.36]) {
    deepPlum.addTRS(N_BOX, sx, 0.18, 0.13, 0, sx < 0 ? 0.22 : -0.22, 0, 0.08, 0.58, 0.24, backMatrix);
    deepPlum.addTRS(armGeo, sx, 0.7, 0.04, Math.PI / 2, 0, 0);
    wood.addTRS(armPostGeo, sx, 0.57, 0.29);
    gold.addTRS(armFinialGeo, sx, 0.68, 0.355);
  }

  for (const g of [
    legGeo,
    footGeo,
    rollGeo,
    btnGeo,
    archGeo,
    finialGeo,
    armGeo,
    armPostGeo,
    armFinialGeo,
  ]) {
    g.dispose();
  }

  return {
    wood: wood.build()!,
    gold: gold.build()!,
    velvet: velvet.build()!,
    deepPlum: deepPlum.build()!,
  };
})();

const DRAWER_GEOS = (() => {
  const front = new THREE.BoxGeometry(0.49, 0.195, 0.03);
  front.translate(0, 0, 0.455);

  const handle = new THREE.BoxGeometry(0.14, 0.024, 0.026);
  handle.translate(0, 0, 0.485);

  const inner = new GeoCollector();
  inner.addTRS(N_BOX, 0, -0.082, 0.02, 0, 0, 0, 0.45, 0.02, 0.86);
  inner.addTRS(N_BOX, -0.225, -0.005, 0.02, 0, 0, 0, 0.022, 0.17, 0.86);
  inner.addTRS(N_BOX, 0.225, -0.005, 0.02, 0, 0, 0, 0.022, 0.17, 0.86);
  inner.addTRS(N_BOX, 0, -0.005, -0.4, 0, 0, 0, 0.45, 0.17, 0.022);

  return { front, handle, inner: inner.build()! };
})();

const SKULL_GEOS = (() => {
  const bone = new GeoCollector();
  const socket = new GeoCollector();
  const craniumGeo = normalizeForMerge(new THREE.SphereGeometry(0.115, 12, 10));
  const eyeGeo = normalizeForMerge(new THREE.SphereGeometry(0.026, 8, 8));
  const noseGeo = normalizeForMerge(new THREE.ConeGeometry(0.016, 0.032, 4));

  bone.addTRS(craniumGeo, 0, 0.12, 0);
  bone.addTRS(N_BOX, 0, 0.055, 0.055, 0, 0, 0, 0.12, 0.085, 0.1);
  socket.addTRS(eyeGeo, -0.04, 0.11, 0.098);
  socket.addTRS(eyeGeo, 0.04, 0.11, 0.098);
  socket.addTRS(noseGeo, 0, 0.075, 0.105);

  craniumGeo.dispose();
  eyeGeo.dispose();
  noseGeo.dispose();

  return { bone: bone.build()!, socket: socket.build()! };
})();

const CANDELABRA_GEOS = (() => {
  const iron = new GeoCollector();
  const gold = new GeoCollector();
  const wax = new GeoCollector();

  const baseGeo = normalizeForMerge(new THREE.CylinderGeometry(0.22, 0.28, 0.08, 10));
  const stemGeo = normalizeForMerge(new THREE.CylinderGeometry(0.026, 0.042, 1.88, 8));
  const waxShort = normalizeForMerge(new THREE.CylinderGeometry(0.024, 0.028, 0.17, 8));
  const waxTall = normalizeForMerge(new THREE.CylinderGeometry(0.024, 0.028, 0.24, 8));

  iron.addTRS(baseGeo, 0, 0.04, 0);
  iron.addTRS(stemGeo, 0, 0.98, 0);
  gold.addTRS(N_BOX, 0, 1.88, 0, 0, 0, 0, 0.48, 0.035, 0.035);
  wax.addTRS(waxShort, -0.2, 1.9 + 0.17 / 2, 0);
  wax.addTRS(waxTall, 0, 1.9 + 0.24 / 2, 0);
  wax.addTRS(waxShort, 0.2, 1.9 + 0.17 / 2, 0);

  baseGeo.dispose();
  stemGeo.dispose();
  waxShort.dispose();
  waxTall.dispose();

  return { iron: iron.build()!, gold: gold.build()!, wax: wax.build()! };
})();

const CHANDELIER_ASSETS = (() => {
  const yOff = WALL_HEIGHT - 3.55 - WALL_HEIGHT; // -3.55
  const parent = new THREE.Matrix4().makeTranslation(0, yOff, 0);

  const iron = new GeoCollector();
  const gold = new GeoCollector();
  const wax = new GeoCollector();
  const crystal = new GeoCollector();
  const flameMatrices: THREE.Matrix4[] = [];

  const rodGeo = normalizeForMerge(new THREE.CylinderGeometry(0.032, 0.032, 3.4, 6));
  const coreGeo = normalizeForMerge(new THREE.CylinderGeometry(0.09, 0.14, 0.95, 10));
  const outerIronRing = normalizeForMerge(new THREE.TorusGeometry(1.45, 0.052, 8, 28));
  const outerGoldRing = normalizeForMerge(new THREE.TorusGeometry(1.47, 0.022, 6, 28));
  const innerIronRing = normalizeForMerge(new THREE.TorusGeometry(0.84, 0.038, 8, 22));
  const innerGoldRing = normalizeForMerge(new THREE.TorusGeometry(0.86, 0.018, 6, 22));
  const armGeo = normalizeForMerge(new THREE.CylinderGeometry(0.018, 0.024, 1.45, 5));
  const outCupGeo = normalizeForMerge(new THREE.CylinderGeometry(0.075, 0.04, 0.04, 8));
  const outWaxGeo = normalizeForMerge(new THREE.CylinderGeometry(0.032, 0.036, 0.22, 8));
  const inCupGeo = normalizeForMerge(new THREE.CylinderGeometry(0.065, 0.035, 0.035, 8));
  const inWaxGeo = normalizeForMerge(new THREE.CylinderGeometry(0.028, 0.032, 0.19, 8));

  iron.addTRS(rodGeo, 0, 1.85, 0, 0, 0, 0, 1, 1, 1, parent);
  gold.addTRS(coreGeo, 0, 0.32, 0, 0, 0, 0, 1, 1, 1, parent);
  gold.addTRS(N_OCT, 0, -0.35, 0, 0, 0, 0, 0.14, 0.14, 0.14, parent);
  iron.addTRS(outerIronRing, 0, 0, 0, Math.PI / 2, 0, 0, 1, 1, 1, parent);
  gold.addTRS(outerGoldRing, 0, 0.04, 0, Math.PI / 2, 0, 0, 1, 1, 1, parent);
  iron.addTRS(innerIronRing, 0, 0.68, 0, Math.PI / 2, 0, 0, 1, 1, 1, parent);
  gold.addTRS(innerGoldRing, 0, 0.71, 0, Math.PI / 2, 0, 0, 1, 1, 1, parent);

  const dummy = new THREE.Object3D();
  const outerCount = 10;
  for (let i = 0; i < outerCount; i++) {
    const angle = (i / outerCount) * Math.PI * 2;
    const cx = Math.cos(angle) * 1.45;
    const cz = Math.sin(angle) * 1.45;
    iron.addTRS(armGeo, cx * 0.5, 0.02, cz * 0.5, 0, -angle, Math.PI / 2, 1, 1, 1, parent);
    gold.addTRS(outCupGeo, cx, 0.08, cz, 0, 0, 0, 1, 1, 1, parent);
    wax.addTRS(outWaxGeo, cx, 0.21, cz, 0, 0, 0, 1, 1, 1, parent);
    crystal.addTRS(N_OCT, cx, -0.12, cz, 0, 0, 0, 0.055, 0.055, 0.055, parent);

    dummy.position.set(cx, yOff + 0.32, cz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(1.05);
    dummy.updateMatrix();
    flameMatrices.push(dummy.matrix.clone());
  }

  const innerCount = 5;
  for (let i = 0; i < innerCount; i++) {
    const angle = (i / innerCount) * Math.PI * 2 + 0.3;
    const cx = Math.cos(angle) * 0.84;
    const cz = Math.sin(angle) * 0.84;
    gold.addTRS(inCupGeo, cx, 0.74, cz, 0, 0, 0, 1, 1, 1, parent);
    wax.addTRS(inWaxGeo, cx, 0.85, cz, 0, 0, 0, 1, 1, 1, parent);

    dummy.position.set(cx, yOff + 0.945, cz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(0.92);
    dummy.updateMatrix();
    flameMatrices.push(dummy.matrix.clone());
  }

  for (const g of [
    rodGeo,
    coreGeo,
    outerIronRing,
    outerGoldRing,
    innerIronRing,
    innerGoldRing,
    armGeo,
    outCupGeo,
    outWaxGeo,
    inCupGeo,
    inWaxGeo,
  ]) {
    g.dispose();
  }

  return {
    ironGeo: iron.build()!,
    goldGeo: gold.build()!,
    waxGeo: wax.build()!,
    crystalGeo: crystal.build()!,
    flameMatrices,
  };
})();

// Shared DrawerContents geometries & materials
const DC_GEOS = {
  scrollBody: new THREE.CylinderGeometry(0.024, 0.024, 0.26, 10),
  scrollBand: new THREE.CylinderGeometry(0.026, 0.026, 0.025, 10),
  keyRing: new THREE.TorusGeometry(0.024, 0.005, 6, 12),
  keyShaft: new THREE.CylinderGeometry(0.0045, 0.0045, 0.11, 6),
  keyBit: new THREE.BoxGeometry(0.028, 0.012, 0.008),
  watchCase: new THREE.CylinderGeometry(0.045, 0.045, 0.018, 14),
  watchFace: new THREE.CylinderGeometry(0.036, 0.036, 0.004, 14),
  inkBody: new THREE.BoxGeometry(0.065, 0.075, 0.065),
  inkCap: new THREE.CylinderGeometry(0.02, 0.022, 0.024, 8),
  stub: new THREE.CylinderGeometry(0.026, 0.03, 0.065, 10),
  journalCover: new THREE.BoxGeometry(0.19, 0.036, 0.25),
  journalPages: new THREE.BoxGeometry(0.018, 0.028, 0.23),
  miniSkullHead: new THREE.SphereGeometry(0.11, 10, 8),
  miniSkullEye: new THREE.SphereGeometry(0.025, 6, 6),
  specRim: new THREE.TorusGeometry(0.022, 0.003, 6, 14),
  specBridge: new THREE.BoxGeometry(0.028, 0.004, 0.004),
};

interface LibraryMaterials {
  floor: THREE.MeshStandardMaterial;
  wall: THREE.MeshStandardMaterial;
  pillar: THREE.MeshStandardMaterial;
  ceiling: THREE.MeshStandardMaterial;
  rug: THREE.MeshStandardMaterial;
  books: THREE.MeshStandardMaterial;
  wood: THREE.MeshStandardMaterial;
  iron: THREE.MeshStandardMaterial;
  cobweb: THREE.MeshBasicMaterial;
  paintings: THREE.MeshStandardMaterial[];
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
        <mesh geometry={DC_GEOS.scrollBody} material={MAT_IVORY_WAX} />
        <mesh geometry={DC_GEOS.scrollBand} material={MAT_PLUM_VELVET} />
      </group>
    );
  }
  if (item === 'key') {
    return (
      <group position={[-0.04, 0.014, 0.14]} rotation={[Math.PI / 2, 0, 0.6]}>
        <mesh position={[0, -0.05, 0]} geometry={DC_GEOS.keyRing} material={MAT_ANTIQUE_GOLD} />
        <mesh position={[0, 0.02, 0]} geometry={DC_GEOS.keyShaft} material={MAT_ANTIQUE_GOLD} />
        <mesh position={[0.015, 0.055, 0]} geometry={DC_GEOS.keyBit} material={MAT_ANTIQUE_GOLD} />
      </group>
    );
  }
  if (item === 'watch') {
    return (
      <group position={[0.05, 0.015, 0.16]}>
        <mesh geometry={DC_GEOS.watchCase} material={MAT_ANTIQUE_GOLD} />
        <mesh position={[0, 0.01, 0]} geometry={DC_GEOS.watchFace} material={MAT_IVORY_WAX} />
      </group>
    );
  }
  if (item === 'ink_bottle') {
    return (
      <group position={[-0.06, 0.045, 0.14]}>
        <mesh geometry={DC_GEOS.inkBody} material={ironMat} />
        <mesh position={[0, 0.048, 0]} geometry={DC_GEOS.inkCap} material={MAT_ANTIQUE_GOLD} />
      </group>
    );
  }
  if (item === 'candle_stub') {
    return (
      <group position={[0.02, 0.032, 0.15]}>
        <mesh geometry={DC_GEOS.stub} material={MAT_IVORY_WAX} />
      </group>
    );
  }
  if (item === 'journal') {
    return (
      <group position={[0, 0.024, 0.12]} rotation={[0, -0.18, 0]}>
        <mesh geometry={DC_GEOS.journalCover} material={MAT_PLUM_VELVET} />
        <mesh position={[0.088, 0, 0]} geometry={DC_GEOS.journalPages} material={MAT_IVORY_WAX} />
      </group>
    );
  }
  if (item === 'mini_skull') {
    return (
      <group position={[0.02, 0.01, 0.14]} rotation={[0, 0.3, 0]} scale={0.52}>
        <mesh position={[0, 0.11, 0]} geometry={DC_GEOS.miniSkullHead} material={MAT_AGED_BONE} />
        <mesh position={[-0.035, 0.1, 0.09]} geometry={DC_GEOS.miniSkullEye} material={MAT_EYE_SOCKET} />
        <mesh position={[0.035, 0.1, 0.09]} geometry={DC_GEOS.miniSkullEye} material={MAT_EYE_SOCKET} />
      </group>
    );
  }

  return (
    <group position={[0, 0.014, 0.16]} rotation={[Math.PI / 2, 0, 0.25]}>
      <mesh position={[-0.035, 0, 0]} geometry={DC_GEOS.specRim} material={MAT_ANTIQUE_GOLD} />
      <mesh position={[0.035, 0, 0]} geometry={DC_GEOS.specRim} material={MAT_ANTIQUE_GOLD} />
      <mesh geometry={DC_GEOS.specBridge} material={MAT_ANTIQUE_GOLD} />
    </group>
  );
}

function GrandChandelier({
  lightId,
  floor,
  ironMat,
}: {
  lightId: string;
  floor: number;
  ironMat: THREE.MeshStandardMaterial;
}) {
  const isOff = useVeyluneStore((s) =>
    isStandingLightOffByFloorRule(lightId, floor, s.extinguishedLights ?? {})
  );
  const swayRef = useRef<THREE.Group>(null);
  const flamesRef = useRef<THREE.InstancedMesh>(null);
  const phase = useMemo(() => (lightId.charCodeAt(0) * 1.3 + lightId.length) % 6.28, [lightId]);

  const flameGeo = useMemo(() => getSharedFlameGeometry(), []);
  const flameMat = useMemo(() => getSharedWorldFlameMaterial(), []);

  useEffect(() => {
    const mesh = flamesRef.current;
    if (!mesh) return;
    const matrices = CHANDELIER_ASSETS.flameMatrices;
    for (let i = 0; i < matrices.length; i++) {
      mesh.setMatrixAt(i, matrices[i]);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, []);

  useFrame(({ clock }) => {
    if (!swayRef.current) return;
    const t = clock.getElapsedTime();
    swayRef.current.rotation.z = Math.sin(t * 0.45 + phase) * 0.012;
    swayRef.current.rotation.x = Math.cos(t * 0.37 + phase) * 0.009;
  });

  return (
    <group position={[0, WALL_HEIGHT, 0]}>
      <group ref={swayRef}>
        <mesh geometry={CHANDELIER_ASSETS.ironGeo} material={ironMat} raycast={NO_RAYCAST} />
        <mesh geometry={CHANDELIER_ASSETS.goldGeo} material={MAT_ANTIQUE_GOLD} raycast={NO_RAYCAST} />
        <mesh geometry={CHANDELIER_ASSETS.waxGeo} material={MAT_IVORY_WAX} raycast={NO_RAYCAST} />
        <mesh geometry={CHANDELIER_ASSETS.crystalGeo} material={MAT_CRYSTAL} raycast={NO_RAYCAST} />
        <instancedMesh
          ref={flamesRef}
          args={[flameGeo, flameMat, CHANDELIER_ASSETS.flameMatrices.length]}
          visible={!isOff}
          raycast={NO_RAYCAST}
        />
      </group>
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

function ChunkBookOverlays({ shelves }: { shelves: ShelfPlacement[] }) {
  const hoveredBookSlot = useVeyluneStore((s) => s.hoveredBookSlot);
  const editedBooks = useVeyluneStore((s) => s.editedBooks);

  const shelfMap = useMemo(() => {
    const m = new Map<string, ShelfPlacement>();
    for (const s of shelves) m.set(s.id, s);
    return m;
  }, [shelves]);

  const editedInChunk = useMemo(() => {
    const arr: Array<{
      shelf: ShelfPlacement;
      bookKey: string;
      side: number;
      rowIdx: number;
      colIdx: number;
    }> = [];
    for (const b of Object.values(editedBooks ?? {})) {
      const shelf = shelfMap.get(b.shelf_id);
      if (!shelf) continue;
      if (hoveredBookSlot?.shelfId === shelf.id && hoveredBookSlot?.bookKey === b.book_key) {
        continue;
      }
      arr.push({
        shelf,
        bookKey: b.book_key,
        side: b.side,
        rowIdx: b.row_idx,
        colIdx: b.col_idx,
      });
    }
    return arr;
  }, [editedBooks, hoveredBookSlot, shelfMap]);

  const hoveredShelf = hoveredBookSlot ? shelfMap.get(hoveredBookSlot.shelfId) : undefined;

  if (!hoveredShelf && editedInChunk.length === 0) return null;

  return (
    <>
      {editedInChunk.map((item) => {
        const y = 0.18 + item.rowIdx * 0.96 + 0.44;
        const z = -1.25 + (item.colIdx + 0.5) * 0.25;
        return (
          <group
            key={item.bookKey}
            position={[item.shelf.localX, 0, item.shelf.localZ]}
            rotation={[0, item.shelf.rotY ?? 0, item.shelf.tiltZ ?? 0]}
          >
            <mesh
              position={[item.side * 0.27, y, z]}
              geometry={BOOK_SLOT_GEO}
              material={BOOK_EDITED_MAT}
              raycast={NO_RAYCAST}
            />
          </group>
        );
      })}
      {hoveredShelf && hoveredBookSlot && (
        <group
          position={[hoveredShelf.localX, 0, hoveredShelf.localZ]}
          rotation={[0, hoveredShelf.rotY ?? 0, hoveredShelf.tiltZ ?? 0]}
        >
          <AnimatedHoveredBook
            key={hoveredBookSlot.bookKey}
            side={hoveredBookSlot.side}
            row={hoveredBookSlot.row}
            col={hoveredBookSlot.col}
          />
        </group>
      )}
    </>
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
    mesh.computeBoundingSphere();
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

interface DrawerMeta {
  id: string;
  deskPos: [number, number, number];
  deskRotY: number;
  sideX: number;
  y: number;
  item: DrawerItemKind;
  baseMatrix: THREE.Matrix4;
  interactBase: HoveredInteractable;
}

interface FlameMeta {
  lightId: string;
  position: THREE.Vector3;
  scale: number;
}

interface LightHitMeta {
  lightId: string;
  matrix: THREE.Matrix4;
  onLabel: string;
  offLabel: string;
  interactable: HoveredInteractable;
}

interface LooseBookState {
  lx: number;
  lz: number;
  vx: number;
  vz: number;
  rotY: number;
  angVel: number;
  color: string;
}

interface BuiltChunkData {
  // Static merged geometries
  floorGeo: THREE.BufferGeometry | null;
  ceilingGeo: THREE.BufferGeometry | null;
  wallGeo: THREE.BufferGeometry | null;
  pillarGeo: THREE.BufferGeometry | null;
  rugGeo: THREE.BufferGeometry | null;
  woodGeo: THREE.BufferGeometry | null;
  darkWoodGeo: THREE.BufferGeometry | null;
  goldGeo: THREE.BufferGeometry | null;
  ironGeo: THREE.BufferGeometry | null;
  waxGeo: THREE.BufferGeometry | null;
  deepPlumGeo: THREE.BufferGeometry | null;
  cobwebGeo: THREE.BufferGeometry | null;
  paintingBatches: Array<{ variant: number; geo: THREE.BufferGeometry }>;
  disposables: THREE.BufferGeometry[];

  // Instanced metadata
  shelfMatrices: THREE.Matrix4[];
  shelfBookMatrices: THREE.Matrix4[];
  shelfInteractables: HoveredInteractable[];

  chairMatrices: THREE.Matrix4[];
  chairInteractables: Array<HoveredInteractable | null>;

  drawers: DrawerMeta[];
  drawerInteractables: HoveredInteractable[];

  bookStackMatrices: THREE.Matrix4[];
  bookStackColors: THREE.Color[];

  looseBookInitials: LooseBookState[];

  rubbleMatrices: THREE.Matrix4[];
  skullMatrices: THREE.Matrix4[];
  chainMatrices: THREE.Matrix4[];
  candelabraMatrices: THREE.Matrix4[];

  flames: FlameMeta[];
  lightHits: LightHitMeta[];
  lightInteractables: HoveredInteractable[];
}

function buildChunkData(layout: ChunkLayout, paintingCount: number): BuiltChunkData {
  const {
    cx,
    floor,
    cz,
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

  const key = floor === 0 ? `${cx}_${cz}` : `${cx}_f${floor}_${cz}`;
  const dummy = new THREE.Object3D();

  const floorCol = new GeoCollector();
  const ceilingCol = new GeoCollector();
  const wallCol = new GeoCollector();
  const pillarCol = new GeoCollector();
  const rugCol = new GeoCollector();
  const woodCol = new GeoCollector();
  const darkWoodCol = new GeoCollector();
  const goldCol = new GeoCollector();
  const ironCol = new GeoCollector();
  const waxCol = new GeoCollector();
  const deepPlumCol = new GeoCollector();
  const cobwebCol = new GeoCollector();
  const paintingCols = new Map<number, GeoCollector>();

  const getPaintingCol = (idx: number) => {
    const v = ((idx % paintingCount) + paintingCount) % paintingCount;
    let col = paintingCols.get(v);
    if (!col) {
      col = new GeoCollector();
      paintingCols.set(v, col);
    }
    return col;
  };

  const { isWell, upTransition, downArrival, ceilingHoles, floorHoles } = getRoomVerticalFeatures(
    cx,
    floor,
    cz
  );

  // Floor (excluding holes from stairs rising below or Well shaft) & wood zones & aisle rug & ceiling (excluding holes above)
  for (const r of buildRectsExcludingHoles(
    -CHUNK_SIZE / 2,
    CHUNK_SIZE / 2,
    -CHUNK_SIZE / 2,
    CHUNK_SIZE / 2,
    floorHoles
  )) {
    floorCol.addTRS(N_PLANE, r.x, 0, r.z, -Math.PI / 2, 0, 0, r.w, r.d, 1);
  }
  for (const wz of woodZones) {
    for (const r of buildRectsExcludingHoles(
      wz.x - wz.width * 0.5,
      wz.x + wz.width * 0.5,
      wz.z - wz.depth * 0.5,
      wz.z + wz.depth * 0.5,
      floorHoles
    )) {
      woodCol.addTRS(N_PLANE, r.x, 0.006, r.z, -Math.PI / 2, 0, 0, r.w, r.d, 1);
    }
  }
  if (!isWell && (archetype === 'whisper_gallery' || archetype === 'grand_nave')) {
    rugCol.addTRS(N_PLANE, 0, 0.01, 0, -Math.PI / 2, 0, 0, 3.4, CHUNK_SIZE - 0.1, 1);
  }
  for (const r of buildRectsExcludingHoles(
    -CHUNK_SIZE / 2,
    CHUNK_SIZE / 2,
    -CHUNK_SIZE / 2,
    CHUNK_SIZE / 2,
    ceilingHoles
  )) {
    ceilingCol.addTRS(N_PLANE, r.x, WALL_HEIGHT, r.z, Math.PI / 2, 0, 0, r.w, r.d, 1);
  }
  if (!isWell) {
    darkWoodCol.addTRS(N_BOX, 0, WALL_HEIGHT - 0.22, 0, 0, 0, 0, CHUNK_SIZE, 0.4, 0.3);
    darkWoodCol.addTRS(N_BOX, 0, WALL_HEIGHT - 0.22, 0, 0, 0, 0, 0.3, 0.4, CHUNK_SIZE);
  } else {
    // Tall Well atrium curb, brass handrails, balusters, and corner structural iron mullions
    const wh = WELL_HALF_EXTENT;
    const span = wh * 2 + 0.16;
    darkWoodCol.addTRS(N_BOX, 0, 0.08, -wh, 0, 0, 0, span, 0.16, 0.18);
    darkWoodCol.addTRS(N_BOX, 0, 0.08, wh, 0, 0, 0, span, 0.16, 0.18);
    darkWoodCol.addTRS(N_BOX, -wh, 0.08, 0, 0, 0, 0, 0.18, 0.16, span);
    darkWoodCol.addTRS(N_BOX, wh, 0.08, 0, 0, 0, 0, 0.18, 0.16, span);

    goldCol.addTRS(N_BOX, 0, 1.05, -wh, 0, 0, 0, span, 0.07, 0.09);
    goldCol.addTRS(N_BOX, 0, 1.05, wh, 0, 0, 0, span, 0.07, 0.09);
    goldCol.addTRS(N_BOX, -wh, 1.05, 0, 0, 0, 0, 0.09, 0.07, span);
    goldCol.addTRS(N_BOX, wh, 1.05, 0, 0, 0, 0, 0.09, 0.07, span);

    for (const off of [-3.0, -1.8, -0.6, 0.6, 1.8, 3.0]) {
      ironCol.addTRS(N_BOX, off, 0.56, -wh, 0, 0, 0, 0.05, 0.96, 0.05);
      ironCol.addTRS(N_BOX, off, 0.56, wh, 0, 0, 0, 0.05, 0.96, 0.05);
      ironCol.addTRS(N_BOX, -wh, 0.56, off, 0, 0, 0, 0.05, 0.96, 0.05);
      ironCol.addTRS(N_BOX, wh, 0.56, off, 0, 0, 0, 0.05, 0.96, 0.05);
    }
    for (const sx of [-wh, wh]) {
      for (const sz of [-wh, wh]) {
        ironCol.addTRS(N_BOX, sx, WALL_HEIGHT * 0.5, sz, 0, 0, 0, 0.14, WALL_HEIGHT, 0.14);
      }
    }
  }

  // Floor Clockwork standing clock & brass pendulum accent (0 extra draw calls)
  if (getFloorProfile(floor).rule === 'Clock') {
    darkWoodCol.addTRS(N_BOX, -6.35, 1.55, -6.35, 0, Math.PI / 4, 0, 0.62, 3.1, 0.44);
    goldCol.addTRS(N_BOX, -6.08, 2.55, -6.08, 0, Math.PI / 4, 0, 0.44, 0.44, 0.08);
    goldCol.addTRS(N_BOX, -6.08, 1.35, -6.08, 0, Math.PI / 4, 0, 0.05, 1.25, 0.05);
  }

  // Hand-built 7th floor landmark set pieces (at central hub room cx=0, cz=0 of ±7, ±14, ...)
  const landmark = getSeventhFloorLandmark(floor);
  if (landmark && cx === 0 && cz === 0) {
    if (landmark.kind === 'burned_reading_room') {
      // Charred fallen ceiling rafters & scorched ember lectern in center nave
      ironCol.addTRS(N_BOX, 0, 1.15, -1.6, 0.42, 0.25, -0.32, 0.26, 4.8, 0.26);
      darkWoodCol.addTRS(N_BOX, 1.1, 1.35, 1.4, -0.35, -0.2, 0.45, 0.24, 4.4, 0.24);
      ironCol.addTRS(N_BOX, 0, 0.65, 0, 0, 0, 0, 1.2, 1.3, 1.2);
      goldCol.addTRS(N_BOX, 0, 1.35, 0, 0, 0, 0, 0.9, 0.14, 0.9);
    } else if (landmark.kind === 'clock_floor_13_chimes') {
      // Towering central brass clockwork wheel + 13 vertical chime pipes overhead
      goldCol.addTRS(N_BOX, 0, 4.8, 0, 0, 0, 0, 3.8, 0.18, 0.22);
      goldCol.addTRS(N_BOX, 0, 4.8, 0, 0, 0, Math.PI / 2, 3.8, 0.18, 0.22);
      goldCol.addTRS(N_BOX, 0, 4.8, 0, 0, 0, Math.PI / 4, 3.2, 0.14, 0.18);
      goldCol.addTRS(N_BOX, 0, 4.8, 0, 0, 0, -Math.PI / 4, 3.2, 0.14, 0.18);
      for (let c = 0; c < 13; c++) {
        const ang = (c / 13) * Math.PI * 2;
        const rad = 4.6;
        const height = 1.6 + ((c % 5) * 0.45);
        goldCol.addTRS(
          N_BOX,
          Math.cos(ang) * rad,
          WALL_HEIGHT - height * 0.5 - 0.6,
          Math.sin(ang) * rad,
          0,
          0,
          0,
          0.11,
          height,
          0.11
        );
      }
    } else if (landmark.kind === 'letter_cathedral') {
      // Vaulted stone choir ribs & stacked lectern tiers in Letter Cathedral
      for (const side of [-2.4, 2.4]) {
        pillarCol.addTRS(N_BOX, side, 4.5, -2.5, 0, 0, side > 0 ? 0.18 : -0.18, 0.42, 8.6, 0.42);
        pillarCol.addTRS(N_BOX, side, 4.5, 2.5, 0, 0, side > 0 ? 0.18 : -0.18, 0.42, 8.6, 0.42);
      }
      darkWoodCol.addTRS(N_BOX, 0, 0.35, -3.2, 0, 0, 0, 3.6, 0.7, 1.1);
      goldCol.addTRS(N_BOX, 0, 1.25, -3.2, 0, 0, 0, 1.2, 0.12, 0.8);
    }
  }

  // Authored Echo room vignette prop accents (~1 per 8 rooms, merged into zero extra draws)
  const echoRoom = getEchoRoomAt(cx, floor, cz);
  if (echoRoom) {
    if (echoRoom.kind === 'childs_desk') {
      woodCol.addTRS(N_BOX, -1.6, 0.28, 1.6, 0, 0.3, 0, 0.85, 0.56, 0.55);
      goldCol.addTRS(N_BOX, -1.5, 0.64, 1.6, 0, 0.4, 0, 0.12, 0.12, 0.12);
    } else if (echoRoom.kind === 'locked_study') {
      for (let g = -1; g <= 1; g++) {
        ironCol.addTRS(N_BOX, 3.6 + g * 0.45, 1.8, -3.8, 0, 0, 0, 0.06, 3.6, 0.06);
      }
    } else if (echoRoom.kind === 'ink_vat_alcove') {
      ironCol.addTRS(N_BOX, -3.4, 0.55, -3.4, 0, 0, 0, 0.9, 1.1, 0.9);
      darkWoodCol.addTRS(N_BOX, -2.2, 0.45, -3.6, 0, 0, 0, 0.7, 0.9, 0.7);
    } else if (echoRoom.kind === 'mirror_alcove') {
      goldCol.addTRS(N_BOX, 0, 1.45, -7.8, 0, 0, 0, 1.6, 2.7, 0.12);
    } else {
      woodCol.addTRS(N_BOX, 2.1, 0.55, 2.1, 0, 0.5, 0, 0.6, 1.1, 0.5);
    }
  }

  // Mezzanine balcony
  if (hasBalcony) {
    const mMat = new THREE.Matrix4().makeTranslation(0, 5.45, 0);
    darkWoodCol.addTRS(N_BOX, 0, 0, -7.2, 0, 0, 0, CHUNK_SIZE - 0.8, 0.24, 2.2, mMat);
    darkWoodCol.addTRS(N_BOX, 0, 0, 7.2, 0, 0, 0, CHUNK_SIZE - 0.8, 0.24, 2.2, mMat);
    darkWoodCol.addTRS(N_BOX, -7.2, 0, 0, 0, 0, 0, 2.2, 0.24, CHUNK_SIZE - 5.2, mMat);
    darkWoodCol.addTRS(N_BOX, 7.2, 0, 0, 0, 0, 0, 2.2, 0.24, CHUNK_SIZE - 5.2, mMat);

    goldCol.addTRS(N_BOX, 0, 0.92, -6.15, 0, 0, 0, 12.4, 0.06, 0.06, mMat);
    goldCol.addTRS(N_BOX, 0, 0.92, 6.15, 0, 0, 0, 12.4, 0.06, 0.06, mMat);
    goldCol.addTRS(N_BOX, -6.15, 0.92, 0, 0, 0, 0, 0.06, 0.06, 12.4, mMat);
    goldCol.addTRS(N_BOX, 6.15, 0.92, 0, 0, 0, 0, 0.06, 0.06, 12.4, mMat);

    for (const off of [-5, -2.5, 0, 2.5, 5]) {
      ironCol.addTRS(N_BOX, off, 0.48, -6.15, 0, 0, 0, 0.06, 0.88, 0.06, mMat);
      ironCol.addTRS(N_BOX, off, 0.48, 6.15, 0, 0, 0, 0.06, 0.88, 0.06, mMat);
      ironCol.addTRS(N_BOX, -6.15, 0.48, off, 0, 0, 0, 0.06, 0.88, 0.06, mMat);
      ironCol.addTRS(N_BOX, 6.15, 0.48, off, 0, 0, 0, 0.06, 0.88, 0.06, mMat);
    }
  }

  // Corner pillars
  for (const px of [-7.45, 7.45]) {
    for (const pz of [-7.45, 7.45]) {
      pillarCol.addTRS(N_BOX, px, WALL_HEIGHT / 2, pz, 0, 0, 0, 1.38, WALL_HEIGHT, 1.38);
      goldCol.addTRS(N_BOX, px, 0.24, pz, 0, 0, 0, 1.6, 0.48, 1.6);
      goldCol.addTRS(N_BOX, px, WALL_HEIGHT - 0.28, pz, 0, 0, 0, 1.6, 0.48, 1.6);
    }
  }

  const flames: FlameMeta[] = [];
  const lightHits: LightHitMeta[] = [];
  const pushLightHit = (
    lightId: string,
    px: number,
    py: number,
    pz: number,
    sx: number,
    sy: number,
    sz: number,
    onLabel: string,
    offLabel: string,
    parent?: THREE.Matrix4
  ) => {
    dummy.position.set(px, py, pz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    const m = dummy.matrix.clone();
    if (parent) m.premultiply(parent);
    lightHits.push({
      lightId,
      matrix: m,
      onLabel,
      offLabel,
      interactable: { type: 'light', id: lightId, label: onLabel },
    });
  };
  const pushFlame = (
    lightId: string,
    px: number,
    py: number,
    pz: number,
    scale: number,
    parent?: THREE.Matrix4
  ) => {
    const v = new THREE.Vector3(px, py, pz);
    if (parent) v.applyMatrix4(parent);
    flames.push({ lightId, position: v, scale });
  };

  if (hasChandelier) {
    pushLightHit(
      `${key}_chandelier`,
      0,
      WALL_HEIGHT - 3.2,
      0,
      1.68,
      1.5,
      1.68,
      'Extinguish chandelier',
      'Light chandelier'
    );
  }

  // Arch walls
  const arches: Array<{
    pos: [number, number, number];
    rotY: number;
    wallId: string;
    paintingIdx: number;
    hasLowBeam: boolean;
  }> = [];
  if (hasNorthArch) {
    arches.push({
      pos: [0, 0, -CHUNK_SIZE / 2],
      rotY: 0,
      wallId: `${key}_sconce_n`,
      paintingIdx: northPaintingIdx,
      hasLowBeam: hasLowNorthBeam,
    });
  }
  if (hasWestArch) {
    arches.push({
      pos: [-CHUNK_SIZE / 2, 0, 0],
      rotY: Math.PI / 2,
      wallId: `${key}_sconce_w`,
      paintingIdx: westPaintingIdx,
      hasLowBeam: hasLowWestBeam,
    });
  }

  for (const arch of arches) {
    const archMat = new THREE.Matrix4().compose(
      new THREE.Vector3(...arch.pos),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), arch.rotY),
      new THREE.Vector3(1, 1, 1)
    );

    for (const x of [-5.8, 5.8]) {
      wallCol.addTRS(N_BOX, x, WALL_HEIGHT / 2, 0, 0, 0, 0, 6.4, WALL_HEIGHT, 0.48, archMat);
      goldCol.addTRS(N_BOX, x, 2.65, 0.3, 0, 0, 0, 0.14, 0.36, 0.08, archMat);
      waxCol.addTRS(N_SCONCE_WAX, x, 2.73, 0.42, 0, 0, 0, 1, 1, 1, archMat);
      pushFlame(arch.wallId, x, 2.82, 0.42, 0.8, archMat);
      pushLightHit(
        arch.wallId,
        x,
        2.75,
        0.38,
        0.24,
        0.48,
        0.24,
        'Extinguish wall sconce',
        'Light wall sconce',
        archMat
      );
    }

    // Paintings
    goldCol.addTRS(N_BOX, -4.55, 3.0, 0.28, 0, 0, 0, 1.48, 1.88, 0.07, archMat);
    goldCol.addTRS(N_BOX, 4.55, 3.0, 0.28, 0, 0, 0, 1.48, 1.88, 0.07, archMat);
    getPaintingCol(arch.paintingIdx).addTRS(N_PLANE, -4.55, 3.0, 0.32, 0, 0, 0, 1.28, 1.66, 1, archMat);
    getPaintingCol(arch.paintingIdx + 2).addTRS(
      N_PLANE,
      4.55,
      3.0,
      0.32,
      0,
      0,
      0,
      1.28,
      1.66,
      1,
      archMat
    );

    // Jambs & lintel
    for (const jx of [-2.58, 2.58]) {
      darkWoodCol.addTRS(
        N_BOX,
        jx,
        (WALL_HEIGHT - 3.1) / 2,
        0,
        0,
        0,
        0,
        0.18,
        WALL_HEIGHT - 3.1,
        0.6,
        archMat
      );
    }
    wallCol.addTRS(N_BOX, 0, WALL_HEIGHT - 1.55, 0, 0, 0, 0, 5.4, 3.1, 0.5, archMat);
    goldCol.addTRS(N_BOX, 0, WALL_HEIGHT - 3.12, 0, 0, 0, 0, 5.55, 0.12, 0.62, archMat);

    if (arch.hasLowBeam) {
      darkWoodCol.addTRS(N_BOX, 0, 1.67, 0, 0, 0, 0, 5.32, 0.82, 0.64, archMat);
      goldCol.addTRS(N_BOX, 0, 1.67 - 0.39, 0, 0, 0, 0, 5.34, 0.04, 0.66, archMat);
    }

    if (hasCobwebs) {
      cobwebCol.addTRS(N_PLANE, -1.95, WALL_HEIGHT - 3.65, 0.32, 0, 0, 0, 1.15, 1.15, 1, archMat);
      cobwebCol.addTRS(N_PLANE, 1.95, WALL_HEIGHT - 3.65, 0.32, 0, Math.PI, 0, 1.15, 1.15, 1, archMat);
    }
  }

  // Skulls (room + desk skulls)
  const skullMatrices: THREE.Matrix4[] = [];
  for (const sk of skulls) {
    dummy.position.set(sk.x, sk.y, sk.z);
    dummy.rotation.set(0, sk.rotY, 0);
    dummy.scale.setScalar(sk.scale);
    dummy.updateMatrix();
    const skMat = dummy.matrix.clone();
    skullMatrices.push(skMat);

    if (sk.withCandle) {
      waxCol.addTRS(N_SKULL_WAX, 0, 0.29, 0, 0, 0, 0, 1, 1, 1, skMat);
      if (sk.lightId) {
        pushFlame(sk.lightId, 0, 0.365, 0, 0.72 * sk.scale, skMat);
        pushLightHit(
          sk.lightId,
          0,
          0.3,
          0,
          0.18,
          0.34,
          0.18,
          'Extinguish skull candle',
          'Light skull candle',
          skMat
        );
      }
    }
  }

  // Desks (merged static parts + instanced drawers)
  const drawers: DrawerMeta[] = [];
  const drawerInteractables: HoveredInteractable[] = [];
  for (const desk of desks) {
    const deskMat = new THREE.Matrix4().compose(
      new THREE.Vector3(desk.localX, 0, desk.localZ),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), desk.rotY),
      new THREE.Vector3(1, 1, 1)
    );

    rugCol.addTRS(N_PLANE, 0, 0.014, 0, -Math.PI / 2, 0, 0, 5.2, 4.0, 1, deskMat);
    woodCol.addTRS(N_BOX, 0, 0.88, 0, 0, 0, 0, 2.45, 0.09, 1.25, deskMat);
    deepPlumCol.addTRS(N_BOX, 0, 0.93, 0.06, 0, 0, 0, 1.04, 0.012, 0.62, deskMat);
    goldCol.addTRS(N_BOX, 0, 0.825, 0, 0, 0, 0, 2.49, 0.024, 1.29, deskMat);

    // Open book & inkwell
    const bookM = new THREE.Matrix4().compose(
      new THREE.Vector3(-0.22, 0.945, 0.04),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0.14, 0)),
      new THREE.Vector3(1, 1, 1)
    );
    bookM.premultiply(deskMat);
    waxCol.addTRS(N_BOX, -0.1, 0.01, 0, 0, 0, 0.08, 0.2, 0.02, 0.28, bookM);
    waxCol.addTRS(N_BOX, 0.1, 0.01, 0, 0, 0, -0.08, 0.2, 0.02, 0.28, bookM);

    ironCol.addTRS(N_DESK_INKWELL, 0.38, 0.97, -0.14, 0, 0, 0, 1, 1, 1, deskMat);
    waxCol.addTRS(N_DESK_INKWELL_CAP, 0.42, 1.085, -0.16, 0.22, 0, -0.3, 1, 1, 1, deskMat);

    if (desk.hasSkullCandle) {
      const skM = new THREE.Matrix4().compose(
        new THREE.Vector3(-0.92, 0.925, -0.32),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0.45, 0)),
        new THREE.Vector3(0.82, 0.82, 0.82)
      );
      skM.premultiply(deskMat);
      skullMatrices.push(skM);
    }

    // Desk candles
    const candleId = `${desk.id}_candles`;
    const cGroup = new THREE.Matrix4().makeTranslation(0.84, 0.925, -0.28);
    cGroup.premultiply(deskMat);
    goldCol.addTRS(N_DESK_PLATE, 0, 0.014, 0, 0, 0, 0, 1, 1, 1, cGroup);
    waxCol.addTRS(N_CIRCLE, 0.02, 0.005, 0.02, -Math.PI / 2, 0, 0, 0.19, 0.19, 1, cGroup);
    waxCol.addTRS(N_DESK_WAX_TALL, 0, 0.02 + 0.23 / 2, 0, 0, 0, 0, 1, 1, 1, cGroup);
    waxCol.addTRS(N_DESK_WAX_SHORT, 0.08, 0.02 + 0.14 / 2, 0.04, 0, 0, 0, 1, 1, 1, cGroup);
    waxCol.addTRS(N_DESK_WAX_MID, -0.07, 0.02 + 0.18 / 2, 0.05, 0, 0, 0, 1, 1, 1, cGroup);
    pushFlame(candleId, 0, 0.255, 0, 0.76, cGroup);
    pushFlame(candleId, 0.08, 0.165, 0.04, 0.76, cGroup);
    pushFlame(candleId, -0.07, 0.205, 0.05, 0.76, cGroup);
    pushLightHit(
      candleId,
      0,
      0.14,
      0,
      0.24,
      0.42,
      0.24,
      'Extinguish desk candles',
      'Light desk candles',
      cGroup
    );

    // Pedestals & drawers
    [-0.86, 0.86].forEach((dx, sideIdx) => {
      darkWoodCol.addTRS(N_BOX, dx - 0.275, 0.42, 0, 0, 0, 0, 0.04, 0.82, 0.98, deskMat);
      darkWoodCol.addTRS(N_BOX, dx + 0.275, 0.42, 0, 0, 0, 0, 0.04, 0.82, 0.98, deskMat);
      darkWoodCol.addTRS(N_BOX, dx, 0.42, -0.47, 0, 0, 0, 0.56, 0.82, 0.04, deskMat);
      darkWoodCol.addTRS(N_BOX, dx, 0.03, 0, 0, 0, 0, 0.58, 0.06, 1.0, deskMat);

      [0.68, 0.44, 0.2].forEach((dy, rowIdx) => {
        const drawerId = `${desk.id}_d_${sideIdx}_${rowIdx}`;
        const item = desk.drawerItems?.[sideIdx * 3 + rowIdx] ?? 'empty';
        const baseM = new THREE.Matrix4().makeTranslation(dx, dy, 0);
        baseM.premultiply(deskMat);
        const interact: HoveredInteractable = {
          type: 'drawer',
          id: drawerId,
          label: 'Open drawer',
        };
        drawers.push({
          id: drawerId,
          deskPos: [desk.localX, 0, desk.localZ],
          deskRotY: desk.rotY,
          sideX: dx,
          y: dy,
          item,
          baseMatrix: baseM,
          interactBase: interact,
        });
        drawerInteractables.push(interact);
      });
    });
  }

  // Shelves (instanced)
  const shelfMatrices: THREE.Matrix4[] = [];
  const shelfBookMatrices: THREE.Matrix4[] = [];
  const shelfInteractables: HoveredInteractable[] = [];
  const bookOffset = new THREE.Matrix4().makeTranslation(0, 2.58, 0);
  for (const s of shelves) {
    dummy.position.set(s.localX, 0, s.localZ);
    dummy.rotation.set(0, s.rotY ?? 0, s.tiltZ ?? 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    shelfMatrices.push(dummy.matrix.clone());
    shelfBookMatrices.push(dummy.matrix.clone().multiply(bookOffset));
    shelfInteractables.push({
      type: 'bookshelf',
      id: s.id,
      label: 'Open book',
      data: { cx, cz },
    });
  }

  // Chairs (instanced)
  const chairMatrices: THREE.Matrix4[] = [];
  const chairInteractables: Array<HoveredInteractable | null> = [];
  for (const c of chairs) {
    const broken = Boolean(c.broken);
    dummy.position.set(c.localX, broken ? 0.38 : 0, c.localZ);
    dummy.rotation.set(broken ? 1.38 : 0, c.rotY, broken ? 0.32 : 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    chairMatrices.push(dummy.matrix.clone());
    chairInteractables.push(
      broken
        ? null
        : {
            type: 'chair',
            id: c.id,
            label: 'Sit in chair',
            data: {
              seatPos: [c.worldX, layout.worldY + 1.24, c.worldZ],
              lookAt: [c.lookX, c.lookZ],
            },
          }
    );
  }

  // Candelabras (instanced)
  const candelabraMatrices: THREE.Matrix4[] = [];
  for (const c of candelabras) {
    const m = new THREE.Matrix4().makeTranslation(c.x, 0, c.z);
    candelabraMatrices.push(m);
    for (const [ox, ch] of [
      [-0.2, 0.17],
      [0, 0.24],
      [0.2, 0.17],
    ]) {
      pushFlame(c.id, ox, 1.9 + ch + 0.005, 0, 0.84, m);
    }
    pushLightHit(
      c.id,
      c.x,
      1.4,
      c.z,
      0.35,
      1.6,
      0.35,
      'Extinguish candelabra',
      'Light candelabra'
    );
  }

  // Rubble (instanced)
  const rubbleMatrices: THREE.Matrix4[] = [];
  for (const r of rubble) {
    dummy.position.set(r.x, r.scale * 0.45, r.z);
    dummy.rotation.set(r.rotY * 0.4, r.rotY, r.rotY * 0.2);
    dummy.scale.setScalar(r.scale);
    dummy.updateMatrix();
    rubbleMatrices.push(dummy.matrix.clone());
  }

  // Chains (instanced)
  const chainMatrices: THREE.Matrix4[] = [];
  const tmpStart = new THREE.Vector3();
  const tmpEnd = new THREE.Vector3();
  const tmpP = new THREE.Vector3();
  const tmpPN = new THREE.Vector3();
  const tmpUp = new THREE.Vector3(0, 1, 0);
  const tmpQuat = new THREE.Quaternion();
  const tmpEuler = new THREE.Euler();
  for (const ch of chains) {
    tmpStart.set(...ch.start);
    tmpEnd.set(...ch.end);
    for (let i = 0; i < ch.links; i++) {
      const t = (i + 0.5) / ch.links;
      tmpP.lerpVectors(tmpStart, tmpEnd, t);
      tmpP.y -= Math.sin(t * Math.PI) * ch.sag;
      const tN = Math.min(1, t + 0.05);
      tmpPN.lerpVectors(tmpStart, tmpEnd, tN);
      tmpPN.y -= Math.sin(tN * Math.PI) * ch.sag;
      tmpPN.sub(tmpP).normalize();
      tmpQuat.setFromUnitVectors(tmpUp, tmpPN);
      tmpEuler.setFromQuaternion(tmpQuat);
      dummy.position.copy(tmpP);
      dummy.rotation.set(tmpEuler.x, tmpEuler.y + (i % 2 === 0 ? 0 : Math.PI / 2), tmpEuler.z);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      chainMatrices.push(dummy.matrix.clone());
    }
  }

  // Book stacks (instanced with instanceColor)
  const bookStackMatrices: THREE.Matrix4[] = [];
  const bookStackColors: THREE.Color[] = [];
  for (const st of bookStacks) {
    const stackM = new THREE.Matrix4().compose(
      new THREE.Vector3(st.x, 0, st.z),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), st.rotY),
      new THREE.Vector3(1, 1, 1)
    );
    for (let bi = 0; bi < st.count; bi++) {
      dummy.position.set(0, 0.03 + bi * 0.056, 0);
      dummy.rotation.set(0, ((bi % 3) - 1) * 0.2, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      bookStackMatrices.push(dummy.matrix.clone().premultiply(stackM));
      bookStackColors.push(new THREE.Color(STACK_COLORS[bi % STACK_COLORS.length]));
    }
  }

  const looseBookInitials: LooseBookState[] = looseBooks.map((lb) => ({
    lx: lb.x,
    lz: lb.z,
    vx: 0,
    vz: 0,
    rotY: lb.rotY,
    angVel: 0,
    color: lb.color,
  }));

  // Stairways, ramps & ladders between floors (merged into room static batches: 0 extra draw calls)
  if (cx === 1 && cz === 0 && floor === 0) {
    // Wayfinding brass plaque post between the NE up ramp and SE down spiral
    darkWoodCol.addTRS(N_BOX, 6.0, 0.5, 0, 0, 0, 0, 0.12, 1.0, 0.12);
  }

  if (downArrival) {
    const { minLx, maxLx, minLz, maxLz } = downArrival;
    const w = maxLx - minLx;
    const d = maxLz - minLz;
    // Hatch rim trim & perimeter guardrails on 3 sides around floor opening
    goldCol.addTRS(N_BOX, (minLx + maxLx) * 0.5, 0.05, minLz, 0, 0, 0, w, 0.1, 0.08);
    goldCol.addTRS(N_BOX, (minLx + maxLx) * 0.5, 0.05, maxLz, 0, 0, 0, w, 0.1, 0.08);
    ironCol.addTRS(N_BOX, maxLx, 0.52, (minLz + maxLz) * 0.5, 0, 0, 0, 0.08, 1.0, d);
    goldCol.addTRS(N_BOX, maxLx, 1.04, (minLz + maxLz) * 0.5, 0, 0, 0, 0.1, 0.06, d);
  }

  if (upTransition) {
    const { minLx, maxLx, minLz, maxLz, centerLx, centerLz, kind } = upTransition;
    const w = maxLx - minLx;
    const d = maxLz - minLz;
    if (kind === 'ramp') {
      const halfD = d * 0.46;
      const zLow = minLz + d * 0.25;
      const zHigh = maxLz - d * 0.25;
      const slopeAng = Math.atan2(WALL_HEIGHT * 0.5, w);
      const slopeLen = Math.hypot(w, WALL_HEIGHT * 0.5);
      // Lower ramp climbing +X -> mid-height, upper ramp returning -X -> WALL_HEIGHT
      woodCol.addTRS(N_BOX, centerLx, WALL_HEIGHT * 0.25, zLow, 0, 0, slopeAng, slopeLen, 0.12, halfD);
      goldCol.addTRS(N_BOX, centerLx, WALL_HEIGHT * 0.25 + 0.9, zLow - halfD * 0.48, 0, 0, slopeAng, slopeLen, 0.05, 0.05);
      woodCol.addTRS(N_BOX, centerLx, WALL_HEIGHT * 0.75, zHigh, 0, 0, -slopeAng, slopeLen, 0.12, halfD);
      goldCol.addTRS(N_BOX, centerLx, WALL_HEIGHT * 0.75 + 0.9, zHigh + halfD * 0.48, 0, 0, -slopeAng, slopeLen, 0.05, 0.05);
      // Mid landing support post at east end
      darkWoodCol.addTRS(N_BOX, maxLx - 0.18, WALL_HEIGHT * 0.25, centerLz, 0, 0, 0, 0.36, WALL_HEIGHT * 0.5, d * 0.95);
    } else if (kind === 'spiral') {
      // Central brass/iron spine
      ironCol.addTRS(N_BOX, centerLx, WALL_HEIGHT * 0.5, centerLz, 0, 0, 0, 0.22, WALL_HEIGHT, 0.22);
      goldCol.addTRS(N_BOX, centerLx, WALL_HEIGHT * 0.5, centerLz, 0, 0, 0, 0.28, 0.24, 0.28);
      const steps = 24;
      const rMid = Math.min(w, d) * 0.3;
      for (let s = 0; s < steps; s++) {
        const prog = (s + 0.5) / steps;
        const ang = prog * Math.PI * 3 - Math.PI;
        const sy = prog * WALL_HEIGHT;
        const tx = centerLx + Math.cos(ang) * rMid;
        const tz = centerLz + Math.sin(ang) * rMid;
        woodCol.addTRS(N_BOX, tx, sy, tz, 0, -ang, 0, rMid * 1.45, 0.09, 0.52);
        ironCol.addTRS(N_BOX, centerLx + Math.cos(ang) * rMid * 1.65, sy + 0.46, centerLz + Math.sin(ang) * rMid * 1.65, 0, 0, 0, 0.05, 0.92, 0.05);
      }
    } else {
      // Wrought-iron climbable ladder in stack bay
      ironCol.addTRS(N_BOX, centerLx - 0.32, WALL_HEIGHT * 0.5, centerLz, 0, 0, 0, 0.07, WALL_HEIGHT + 0.4, 0.07);
      ironCol.addTRS(N_BOX, centerLx + 0.32, WALL_HEIGHT * 0.5, centerLz, 0, 0, 0, 0.07, WALL_HEIGHT + 0.4, 0.07);
      const rungs = 22;
      for (let rg = 1; rg <= rungs; rg++) {
        const ry = (rg / (rungs + 1)) * WALL_HEIGHT;
        goldCol.addTRS(N_BOX, centerLx, ry, centerLz, 0, 0, 0, 0.64, 0.05, 0.05);
      }
    }
  }

  const disposables: THREE.BufferGeometry[] = [];
  const collect = (col: GeoCollector): THREE.BufferGeometry | null => {
    const geo = col.build();
    if (geo) disposables.push(geo);
    return geo;
  };

  const floorGeo = collect(floorCol);
  const ceilingGeo = collect(ceilingCol);
  const wallGeo = collect(wallCol);
  const pillarGeo = collect(pillarCol);
  const rugGeo = collect(rugCol);
  const woodGeo = collect(woodCol);
  const darkWoodGeo = collect(darkWoodCol);
  const goldGeo = collect(goldCol);
  const ironGeo = collect(ironCol);
  const waxGeo = collect(waxCol);
  const deepPlumGeo = collect(deepPlumCol);
  const cobwebGeo = collect(cobwebCol);

  const paintingBatches: Array<{ variant: number; geo: THREE.BufferGeometry }> = [];
  paintingCols.forEach((col, variant) => {
    const geo = collect(col);
    if (geo) paintingBatches.push({ variant, geo });
  });

  // Unused glassPatches check kept via GlassDebrisField
  void glassPatches;

  return {
    floorGeo,
    ceilingGeo,
    wallGeo,
    pillarGeo,
    rugGeo,
    woodGeo,
    darkWoodGeo,
    goldGeo,
    ironGeo,
    waxGeo,
    deepPlumGeo,
    cobwebGeo,
    paintingBatches,
    disposables,
    shelfMatrices,
    shelfBookMatrices,
    shelfInteractables,
    chairMatrices,
    chairInteractables,
    drawers,
    drawerInteractables,
    bookStackMatrices,
    bookStackColors,
    looseBookInitials,
    rubbleMatrices,
    skullMatrices,
    chainMatrices,
    candelabraMatrices,
    flames,
    lightHits,
    lightInteractables: lightHits.map((lh) => lh.interactable),
  };
}

function populateMatrices(mesh: THREE.InstancedMesh | null, matrices: THREE.Matrix4[]): void {
  if (!mesh || matrices.length === 0) return;
  for (let i = 0; i < matrices.length; i++) {
    mesh.setMatrixAt(i, matrices[i]);
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingBox();
  mesh.computeBoundingSphere();
}

const ChunkModule = memo(function ChunkModule({
  layout,
  mats,
}: {
  layout: ChunkLayout;
  mats: LibraryMaterials;
}) {
  const { camera } = useThree();
  const extinguishedLights = useVeyluneStore((s) => s.extinguishedLights ?? {});
  const openDrawers = useVeyluneStore((s) => s.openDrawers ?? {});

  const data = useMemo(
    () => buildChunkData(layout, mats.paintings.length),
    [layout, mats.paintings.length]
  );

  useEffect(() => {
    return () => {
      for (const geo of data.disposables) {
        geo.dispose();
      }
    };
  }, [data]);

  const shelfWoodRef = useRef<THREE.InstancedMesh>(null);
  const shelfGoldRef = useRef<THREE.InstancedMesh>(null);
  const shelfBooksRef = useRef<THREE.InstancedMesh>(null);
  const chairWoodRef = useRef<THREE.InstancedMesh>(null);
  const chairGoldRef = useRef<THREE.InstancedMesh>(null);
  const chairVelvetRef = useRef<THREE.InstancedMesh>(null);
  const chairPlumRef = useRef<THREE.InstancedMesh>(null);
  const drawerFrontRef = useRef<THREE.InstancedMesh>(null);
  const drawerHandleRef = useRef<THREE.InstancedMesh>(null);
  const drawerInnerRef = useRef<THREE.InstancedMesh>(null);
  const bookStackRef = useRef<THREE.InstancedMesh>(null);
  const looseBookRef = useRef<THREE.InstancedMesh>(null);
  const rubbleRef = useRef<THREE.InstancedMesh>(null);
  const skullBoneRef = useRef<THREE.InstancedMesh>(null);
  const skullSocketRef = useRef<THREE.InstancedMesh>(null);
  const chainRef = useRef<THREE.InstancedMesh>(null);
  const candIronRef = useRef<THREE.InstancedMesh>(null);
  const candGoldRef = useRef<THREE.InstancedMesh>(null);
  const candWaxRef = useRef<THREE.InstancedMesh>(null);
  const flamesRef = useRef<THREE.InstancedMesh>(null);
  const lightHitRef = useRef<THREE.InstancedMesh>(null);

  const flameGeo = useMemo(() => getSharedFlameGeometry(), []);
  const flameMat = useMemo(() => getSharedWorldFlameMaterial(), []);

  // Mutable animation buffers (allocated once per layout, zero per-frame allocs)
  const drawerSlideZRef = useRef<Float32Array>(new Float32Array(0));
  const looseStateRef = useRef<LooseBookState[]>([]);
  const tmpDummyRef = useRef(new THREE.Object3D());
  const tmpSlideMatRef = useRef(new THREE.Matrix4());
  const tmpOffsetMatRef = useRef(new THREE.Matrix4());

  // Initialize static instanced matrices once per chunk layout
  useEffect(() => {
    populateMatrices(shelfWoodRef.current, data.shelfMatrices);
    populateMatrices(shelfGoldRef.current, data.shelfMatrices);
    populateMatrices(shelfBooksRef.current, data.shelfBookMatrices);

    populateMatrices(chairWoodRef.current, data.chairMatrices);
    populateMatrices(chairGoldRef.current, data.chairMatrices);
    populateMatrices(chairVelvetRef.current, data.chairMatrices);
    populateMatrices(chairPlumRef.current, data.chairMatrices);

    const dLen = data.drawers.length;
    drawerSlideZRef.current = new Float32Array(dLen);
    if (dLen > 0) {
      for (let i = 0; i < dLen; i++) {
        const m = data.drawers[i].baseMatrix;
        drawerFrontRef.current?.setMatrixAt(i, m);
        drawerHandleRef.current?.setMatrixAt(i, m);
        drawerInnerRef.current?.setMatrixAt(i, m);
      }
      for (const dm of [drawerFrontRef.current, drawerHandleRef.current, drawerInnerRef.current]) {
        if (!dm) continue;
        dm.instanceMatrix.needsUpdate = true;
        dm.computeBoundingBox();
        dm.computeBoundingSphere();
      }
    }

    if (bookStackRef.current && data.bookStackMatrices.length > 0) {
      for (let i = 0; i < data.bookStackMatrices.length; i++) {
        bookStackRef.current.setMatrixAt(i, data.bookStackMatrices[i]);
        bookStackRef.current.setColorAt(i, data.bookStackColors[i]);
      }
      bookStackRef.current.instanceMatrix.needsUpdate = true;
      if (bookStackRef.current.instanceColor) {
        bookStackRef.current.instanceColor.needsUpdate = true;
      }
      bookStackRef.current.computeBoundingBox();
      bookStackRef.current.computeBoundingSphere();
    }

    const looseCopy = data.looseBookInitials.map((b) => ({ ...b }));
    looseStateRef.current = looseCopy;
    if (looseBookRef.current && looseCopy.length > 0) {
      const dummy = tmpDummyRef.current;
      const color = new THREE.Color();
      for (let i = 0; i < looseCopy.length; i++) {
        const lb = looseCopy[i];
        dummy.position.set(lb.lx, 0.028, lb.lz);
        dummy.rotation.set(0, lb.rotY, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        looseBookRef.current.setMatrixAt(i, dummy.matrix);
        color.set(lb.color);
        looseBookRef.current.setColorAt(i, color);
      }
      looseBookRef.current.instanceMatrix.needsUpdate = true;
      if (looseBookRef.current.instanceColor) {
        looseBookRef.current.instanceColor.needsUpdate = true;
      }
      looseBookRef.current.computeBoundingBox();
      looseBookRef.current.computeBoundingSphere();
    }

    populateMatrices(rubbleRef.current, data.rubbleMatrices);
    populateMatrices(skullBoneRef.current, data.skullMatrices);
    populateMatrices(skullSocketRef.current, data.skullMatrices);
    populateMatrices(chainRef.current, data.chainMatrices);
    populateMatrices(candIronRef.current, data.candelabraMatrices);
    populateMatrices(candGoldRef.current, data.candelabraMatrices);
    populateMatrices(candWaxRef.current, data.candelabraMatrices);
    populateMatrices(
      lightHitRef.current,
      data.lightHits.map((lh) => lh.matrix)
    );
  }, [data]);

  // Update flame visibility & light labels when extinguishedLights changes (no geometry rebuilds)
  useEffect(() => {
    for (let i = 0; i < data.lightHits.length; i++) {
      const lh = data.lightHits[i];
      const isOff = isStandingLightOffByFloorRule(lh.lightId, layout.floor, extinguishedLights);
      lh.interactable.label = isOff ? lh.offLabel : lh.onLabel;
    }

    const fm = flamesRef.current;
    if (!fm || data.flames.length === 0) return;
    const dummy = tmpDummyRef.current;
    for (let i = 0; i < data.flames.length; i++) {
      const f = data.flames[i];
      const isOff = isStandingLightOffByFloorRule(f.lightId, layout.floor, extinguishedLights);
      dummy.position.copy(f.position);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(isOff ? 0 : f.scale);
      dummy.updateMatrix();
      fm.setMatrixAt(i, dummy.matrix);
    }
    fm.instanceMatrix.needsUpdate = true;
    fm.computeBoundingSphere();
  }, [data, layout.floor, extinguishedLights]);

  // Update drawer labels when openDrawers changes
  useEffect(() => {
    for (let i = 0; i < data.drawers.length; i++) {
      const d = data.drawers[i];
      const isOpen = Boolean(openDrawers[d.id]);
      d.interactBase.label = isOpen ? 'Close drawer' : 'Open drawer';
    }
  }, [data, openDrawers]);

  // Single per-room animation loop for sliding drawers + kickable loose books
  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);

    if (data.drawers.length > 0) {
      const stateOpen = useVeyluneStore.getState().openDrawers ?? {};
      const slides = drawerSlideZRef.current;
      const alpha = 1 - Math.exp(-10 * dt);
      let anyDrawerMoved = false;

      for (let i = 0; i < data.drawers.length; i++) {
        const targetZ = stateOpen[data.drawers[i].id] ? 0.44 : 0;
        const curZ = slides[i];
        if (Math.abs(targetZ - curZ) > 0.0005) {
          const nextZ = THREE.MathUtils.lerp(curZ, targetZ, alpha);
          slides[i] = nextZ;
          tmpOffsetMatRef.current.makeTranslation(0, 0, nextZ);
          tmpSlideMatRef.current.multiplyMatrices(data.drawers[i].baseMatrix, tmpOffsetMatRef.current);
          drawerFrontRef.current?.setMatrixAt(i, tmpSlideMatRef.current);
          drawerHandleRef.current?.setMatrixAt(i, tmpSlideMatRef.current);
          drawerInnerRef.current?.setMatrixAt(i, tmpSlideMatRef.current);
          anyDrawerMoved = true;
        }
      }

      if (anyDrawerMoved) {
        if (drawerFrontRef.current) drawerFrontRef.current.instanceMatrix.needsUpdate = true;
        if (drawerHandleRef.current) drawerHandleRef.current.instanceMatrix.needsUpdate = true;
        if (drawerInnerRef.current) drawerInnerRef.current.instanceMatrix.needsUpdate = true;
      }
    }

    const loose = looseStateRef.current;
    if (loose.length > 0 && looseBookRef.current) {
      const dummy = tmpDummyRef.current;
      const friction = Math.exp(-5.5 * dt);
      let anyBookMoved = false;

      for (let i = 0; i < loose.length; i++) {
        const b = loose[i];
        const wx = layout.worldX + b.lx;
        const wz = layout.worldZ + b.lz;
        const dx = wx - camera.position.x;
        const dz = wz - camera.position.z;
        const distSq = dx * dx + dz * dz;

        if (distSq < 0.34 && distSq > 0.0001) {
          const dist = Math.sqrt(distSq);
          const push = (0.58 - dist) * 5.2;
          b.vx += (dx / dist) * push;
          b.vz += (dz / dist) * push;
          b.angVel += (dx > 0 ? 1 : -1) * push * 1.4;
        }

        if (b.vx * b.vx + b.vz * b.vz > 0.0004 || Math.abs(b.angVel) > 0.005) {
          const nextLx = b.lx + b.vx * dt;
          const nextLz = b.lz + b.vz * dt;
          if (!isWorldBlocked(layout.worldX + nextLx, layout.worldZ + b.lz, 0.1, layout.worldY)) {
            b.lx = nextLx;
          } else {
            b.vx *= -0.35;
          }
          if (!isWorldBlocked(layout.worldX + b.lx, layout.worldZ + nextLz, 0.1, layout.worldY)) {
            b.lz = nextLz;
          } else {
            b.vz *= -0.35;
          }
          b.rotY += b.angVel * dt;
          b.vx *= friction;
          b.vz *= friction;
          b.angVel *= friction;

          dummy.position.set(b.lx, 0.028, b.lz);
          dummy.rotation.set(0, b.rotY, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          looseBookRef.current.setMatrixAt(i, dummy.matrix);
          anyBookMoved = true;
        }
      }

      if (anyBookMoved) {
        looseBookRef.current.instanceMatrix.needsUpdate = true;
      }
    }
  });

  const openDrawerItems = useMemo(
    () => data.drawers.filter((d) => Boolean(openDrawers[d.id]) && d.item !== 'empty'),
    [data.drawers, openDrawers]
  );

  return (
    <group position={[layout.worldX, layout.worldY, layout.worldZ]}>
      {/* Static merged geometry per material */}
      {data.floorGeo && (
        <mesh geometry={data.floorGeo} material={mats.floor} userData={{ placeable: true }} />
      )}
      {data.ceilingGeo && (
        <mesh geometry={data.ceilingGeo} material={mats.ceiling} raycast={NO_RAYCAST} />
      )}
      {data.wallGeo && (
        <mesh geometry={data.wallGeo} material={mats.wall} userData={{ placeable: true }} />
      )}
      {data.pillarGeo && (
        <mesh geometry={data.pillarGeo} material={mats.pillar} userData={{ placeable: true }} />
      )}
      {data.rugGeo && (
        <mesh geometry={data.rugGeo} material={mats.rug} userData={{ placeable: true }} />
      )}
      {data.woodGeo && (
        <mesh geometry={data.woodGeo} material={mats.wood} userData={{ placeable: true }} />
      )}
      {data.darkWoodGeo && (
        <mesh geometry={data.darkWoodGeo} material={MAT_DARK_WOOD} userData={{ placeable: true }} />
      )}
      {data.goldGeo && <mesh geometry={data.goldGeo} material={MAT_ANTIQUE_GOLD} />}
      {data.ironGeo && <mesh geometry={data.ironGeo} material={mats.iron} />}
      {data.waxGeo && <mesh geometry={data.waxGeo} material={MAT_IVORY_WAX} />}
      {data.deepPlumGeo && (
        <mesh geometry={data.deepPlumGeo} material={MAT_DEEP_PLUM} userData={{ placeable: true }} />
      )}
      {data.cobwebGeo && (
        <mesh geometry={data.cobwebGeo} material={mats.cobweb} raycast={NO_RAYCAST} />
      )}
      {data.paintingBatches.map((pb) => (
        <mesh
          key={`paint_${pb.variant}`}
          geometry={pb.geo}
          material={mats.paintings[pb.variant]}
        />
      ))}

      <GlassDebrisField patches={layout.glassPatches} />

      {layout.cx === 1 && layout.cz === 0 && layout.floor === 0 && (
        <mesh
          position={[6.0, 1.06, 0]}
          material={MAT_ANTIQUE_GOLD}
          userData={{
            interactable: {
              type: 'plaque',
              id: 'first_stair_fork',
              label: 'Inspect stair fork (Act I / II)',
            },
          }}
        >
          <boxGeometry args={[0.14, 0.24, 0.54]} />
        </mesh>
      )}

      {layout.hasChandelier && (
        <GrandChandelier
          lightId={
            layout.floor === 0
              ? `${layout.cx}_${layout.cz}_chandelier`
              : `${layout.cx}_f${layout.floor}_${layout.cz}_chandelier`
          }
          floor={layout.floor}
          ironMat={mats.iron}
        />
      )}

      {/* Instanced bookshelves */}
      {data.shelfMatrices.length > 0 && (
        <>
          <instancedMesh
            ref={shelfWoodRef}
            args={[SHELF_WOOD_GEO, MAT_DARK_WOOD, data.shelfMatrices.length]}
          />
          <instancedMesh
            ref={shelfGoldRef}
            args={[SHELF_GOLD_GEO, MAT_ANTIQUE_GOLD, data.shelfMatrices.length]}
          />
          <instancedMesh
            ref={shelfBooksRef}
            args={[BOOKSHELF_BOOKS_GEO, mats.books, data.shelfBookMatrices.length]}
            userData={{ instancedInteractables: data.shelfInteractables, placeable: true }}
          />
        </>
      )}

      {/* Instanced chairs */}
      {data.chairMatrices.length > 0 && (
        <>
          <instancedMesh
            ref={chairWoodRef}
            args={[CHAIR_GEOS.wood, MAT_DARK_WOOD, data.chairMatrices.length]}
            userData={{ instancedInteractables: data.chairInteractables }}
          />
          <instancedMesh
            ref={chairGoldRef}
            args={[CHAIR_GEOS.gold, MAT_ANTIQUE_GOLD, data.chairMatrices.length]}
            raycast={NO_RAYCAST}
          />
          <instancedMesh
            ref={chairVelvetRef}
            args={[CHAIR_GEOS.velvet, MAT_PLUM_VELVET, data.chairMatrices.length]}
            userData={{ instancedInteractables: data.chairInteractables, placeable: true }}
          />
          <instancedMesh
            ref={chairPlumRef}
            args={[CHAIR_GEOS.deepPlum, MAT_DEEP_PLUM, data.chairMatrices.length]}
            userData={{ instancedInteractables: data.chairInteractables }}
          />
        </>
      )}

      {/* Instanced desk drawers */}
      {data.drawers.length > 0 && (
        <>
          <instancedMesh
            ref={drawerFrontRef}
            args={[DRAWER_GEOS.front, mats.wood, data.drawers.length]}
            userData={{ instancedInteractables: data.drawerInteractables }}
          />
          <instancedMesh
            ref={drawerHandleRef}
            args={[DRAWER_GEOS.handle, MAT_ANTIQUE_GOLD, data.drawers.length]}
            userData={{ instancedInteractables: data.drawerInteractables }}
          />
          <instancedMesh
            ref={drawerInnerRef}
            args={[DRAWER_GEOS.inner, MAT_DRAWER_INNER, data.drawers.length]}
            userData={{ instancedInteractables: data.drawerInteractables }}
          />
        </>
      )}

      {openDrawerItems.map((d) => (
        <group key={d.id} position={d.deskPos} rotation={[0, d.deskRotY, 0]}>
          <group position={[d.sideX, d.y - 0.07, 0.44]}>
            <DrawerContents item={d.item} ironMat={mats.iron} />
          </group>
        </group>
      ))}

      {/* Instanced book stacks & loose books */}
      {data.bookStackMatrices.length > 0 && (
        <instancedMesh
          ref={bookStackRef}
          args={[BOOK_STACK_GEO, MAT_BOOK_COLORED, data.bookStackMatrices.length]}
          userData={{ placeable: true }}
        />
      )}
      {data.looseBookInitials.length > 0 && (
        <instancedMesh
          ref={looseBookRef}
          args={[LOOSE_BOOK_GEO, MAT_BOOK_COLORED, data.looseBookInitials.length]}
          userData={{ placeable: true }}
          frustumCulled={false}
        />
      )}

      {/* Instanced rubble, skulls, chains, candelabras */}
      {data.rubbleMatrices.length > 0 && (
        <instancedMesh
          ref={rubbleRef}
          args={[RUBBLE_GEO, MAT_STONE_RUBBLE, data.rubbleMatrices.length]}
        />
      )}
      {data.skullMatrices.length > 0 && (
        <>
          <instancedMesh
            ref={skullBoneRef}
            args={[SKULL_GEOS.bone, MAT_AGED_BONE, data.skullMatrices.length]}
          />
          <instancedMesh
            ref={skullSocketRef}
            args={[SKULL_GEOS.socket, MAT_EYE_SOCKET, data.skullMatrices.length]}
          />
        </>
      )}
      {data.chainMatrices.length > 0 && (
        <instancedMesh
          ref={chainRef}
          args={[CHAIN_LINK_GEO, mats.iron, data.chainMatrices.length]}
          raycast={NO_RAYCAST}
        />
      )}
      {data.candelabraMatrices.length > 0 && (
        <>
          <instancedMesh
            ref={candIronRef}
            args={[CANDELABRA_GEOS.iron, mats.iron, data.candelabraMatrices.length]}
          />
          <instancedMesh
            ref={candGoldRef}
            args={[CANDELABRA_GEOS.gold, MAT_ANTIQUE_GOLD, data.candelabraMatrices.length]}
          />
          <instancedMesh
            ref={candWaxRef}
            args={[CANDELABRA_GEOS.wax, MAT_IVORY_WAX, data.candelabraMatrices.length]}
          />
        </>
      )}

      {/* Instanced stationary flames + zero-draw-call light hitboxes */}
      {data.flames.length > 0 && (
        <instancedMesh
          ref={flamesRef}
          args={[flameGeo, flameMat, data.flames.length]}
          raycast={NO_RAYCAST}
        />
      )}
      {data.lightHits.length > 0 && (
        <instancedMesh
          ref={lightHitRef}
          args={[LIGHT_HIT_GEO, MAT_LIGHT_HIT, data.lightHits.length]}
          userData={{ instancedInteractables: data.lightInteractables }}
        />
      )}

      <ChunkBookOverlays shelves={layout.shelves} />
    </group>
  );
});

interface RoomLightCandidate {
  id: string;
  x: number;
  y: number;
  z: number;
  intensity: number;
  distance: number;
  phase: number;
  isCurrentChunk: boolean;
}

function ActiveRoomLightingAndMysteries() {
  const { camera } = useThree();
  const [cx, cz] = useVeyluneStore((s) => s.currentChunk);
  const currentFloor = useVeyluneStore((s) => s.currentFloor);
  const extinguished = useVeyluneStore((s) => s.extinguishedLights ?? {});
  const seatedChair = useVeyluneStore((s) => s.seatedChair);
  const candleLit = useVeyluneStore((s) => s.candleLit);
  const unlockSecretLetter = useVeyluneStore((s) => s.unlockSecretLetter);

  const lightARef = useRef<THREE.PointLight>(null);
  const lightBRef = useRef<THREE.PointLight>(null);
  const quietSitSeconds = useRef(0);

  const layout = useMemo(() => getChunkLayout(cx, cz, currentFloor), [cx, cz, currentFloor]);

  // Precompute lit room light candidates in the 3x3 chunk neighborhood (recomputed only when chunk or lights change)
  const litCandidates = useMemo<RoomLightCandidate[]>(() => {
    const out: RoomLightCandidate[] = [];
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const rcx = cx + dx;
        const rcz = cz + dz;
        const rLayout = dx === 0 && dz === 0 ? layout : getChunkLayout(rcx, rcz, currentFloor);
        const rKey = currentFloor === 0 ? `${rcx}_${rcz}` : `${rcx}_f${currentFloor}_${rcz}`;
        const isCurrentChunk = dx === 0 && dz === 0;

        if (
          rLayout.hasChandelier &&
          !isStandingLightOffByFloorRule(`${rKey}_chandelier`, currentFloor, extinguished)
        ) {
          out.push({
            id: `${rKey}_chandelier`,
            x: rLayout.worldX,
            y: rLayout.worldY + WALL_HEIGHT - 3.2,
            z: rLayout.worldZ,
            intensity: 14.0,
            distance: 22,
            phase: 0.4,
            isCurrentChunk,
          });
        }
        const firstDesk = rLayout.desks?.[0];
        if (
          firstDesk &&
          !isStandingLightOffByFloorRule(`${firstDesk.id}_candles`, currentFloor, extinguished)
        ) {
          out.push({
            id: `${firstDesk.id}_candles`,
            x: rLayout.worldX + firstDesk.localX + 0.65,
            y: rLayout.worldY + 1.42,
            z: rLayout.worldZ + firstDesk.localZ - 0.15,
            intensity: 4.4,
            distance: 13,
            phase: 2.7,
            isCurrentChunk,
          });
        }
        const firstCand = rLayout.candelabras?.[0];
        if (
          firstCand &&
          !isStandingLightOffByFloorRule(firstCand.id, currentFloor, extinguished)
        ) {
          out.push({
            id: firstCand.id,
            x: rLayout.worldX + firstCand.x,
            y: rLayout.worldY + 2.25,
            z: rLayout.worldZ + firstCand.z,
            intensity: 3.8,
            distance: 13,
            phase: 4.1,
            isCurrentChunk,
          });
        }
      }
    }
    return out;
  }, [cx, cz, currentFloor, layout, extinguished]);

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
    const hellActive = useVeyluneStore.getState().hellActive;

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

    // Pick top 2 nearest lit sources (zero allocations)
    let bestA: RoomLightCandidate | null = null;
    let bestAScore = Infinity;
    let bestB: RoomLightCandidate | null = null;
    let bestBScore = Infinity;

    for (let i = 0; i < litCandidates.length; i++) {
      const c = litCandidates[i];
      const dx = c.x - camera.position.x;
      const dz = c.z - camera.position.z;
      const d2 = dx * dx + dz * dz;
      if (d2 > 26 * 26) continue;
      // Prefer current room sources slightly so room lighting stays anchored
      const score = c.isCurrentChunk ? d2 * 0.65 : d2;
      if (score < bestAScore) {
        bestB = bestA;
        bestBScore = bestAScore;
        bestA = c;
        bestAScore = score;
      } else if (score < bestBScore) {
        bestB = c;
        bestBScore = score;
      }
    }

    if (lightARef.current) {
      if (bestA) {
        lightARef.current.position.set(bestA.x, bestA.y, bestA.z);
        lightARef.current.distance = bestA.distance;
        const target = bestA.intensity * sampleCandleFlicker(t, bestA.phase);
        lightARef.current.intensity = THREE.MathUtils.lerp(
          lightARef.current.intensity,
          target,
          ease
        );
      } else {
        lightARef.current.intensity = THREE.MathUtils.lerp(lightARef.current.intensity, 0, ease);
      }
      lightARef.current.visible = lightARef.current.intensity > 0.01;
    }

    if (lightBRef.current) {
      if (!hellActive && bestB) {
        lightBRef.current.position.set(bestB.x, bestB.y, bestB.z);
        lightBRef.current.distance = bestB.distance;
        const target = bestB.intensity * sampleCandleFlicker(t, bestB.phase);
        lightBRef.current.intensity = THREE.MathUtils.lerp(
          lightBRef.current.intensity,
          target,
          ease
        );
      } else {
        lightBRef.current.intensity = hellActive
          ? 0
          : THREE.MathUtils.lerp(lightBRef.current.intensity, 0, ease);
      }
      lightBRef.current.visible = !hellActive && lightBRef.current.intensity > 0.01;
    }
  });

  const floorProfile = useMemo(() => getFloorProfile(currentFloor), [currentFloor]);

  return (
    <>
      <pointLight
        ref={lightARef}
        color={floorProfile.colors.lightHex}
        intensity={0}
        distance={22}
        decay={2}
      />
      <pointLight
        ref={lightBRef}
        color={floorProfile.colors.lightHex}
        intensity={0}
        distance={13}
        decay={2}
      />
    </>
  );
}

export function InfiniteLibrary() {
  const { scene } = useThree();
  const [playerCx, playerCz] = useVeyluneStore((s) => s.currentChunk);
  const playerFloor = useVeyluneStore((s) => s.currentFloor);
  const hellActive = useVeyluneStore((s) => s.hellActive);
  const floorProfile = useMemo(() => getFloorProfile(playerFloor), [playerFloor]);
  const floodWaterGeo = useMemo(() => new THREE.PlaneGeometry(54, 54), []);
  const floodWaterMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#10303d',
        metalness: 0.72,
        roughness: 0.14,
        transparent: true,
        opacity: 0.46,
      }),
    []
  );

  useEffect(() => {
    return () => {
      floodWaterGeo.dispose();
      floodWaterMat.dispose();
    };
  }, [floodWaterGeo, floodWaterMat]);

  const textures = useMemo(() => getDreamTextures(), []);

  const mats = useMemo<LibraryMaterials>(
    () => ({
      floor: new THREE.MeshStandardMaterial({
        map: textures.floor,
        roughnessMap: textures.floorRoughness,
        bumpMap: textures.surfaceBump,
        bumpScale: 0.025,
        roughness: 0.82,
        metalness: 0.08,
      }),
      wall: new THREE.MeshStandardMaterial({
        map: textures.wall,
        bumpMap: textures.surfaceBump,
        bumpScale: 0.03,
        roughness: 0.88,
      }),
      pillar: new THREE.MeshStandardMaterial({
        map: textures.pillar,
        bumpMap: textures.surfaceBump,
        bumpScale: 0.03,
        roughness: 0.82,
      }),
      ceiling: new THREE.MeshStandardMaterial({
        map: textures.ceiling,
        roughness: 0.92,
      }),
      rug: new THREE.MeshStandardMaterial({
        map: textures.rug,
        roughness: 0.95,
      }),
      books: new THREE.MeshStandardMaterial({
        map: textures.books,
        roughness: 0.86,
      }),
      wood: new THREE.MeshStandardMaterial({
        map: textures.wood,
        bumpMap: textures.surfaceBump,
        bumpScale: 0.015,
        roughness: 0.58,
      }),
      iron: new THREE.MeshStandardMaterial({
        map: textures.rustIron,
        color: '#25232b',
        metalness: 0.7,
        roughness: 0.56,
      }),
      cobweb: new THREE.MeshBasicMaterial({
        map: textures.cobweb,
        transparent: true,
        opacity: 0.45,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
      paintings: textures.paintings.map(
        (map) =>
          new THREE.MeshStandardMaterial({
            map,
            roughness: 0.78,
          })
      ),
    }),
    [textures]
  );

  useEffect(() => {
    if (hellActive) return;
    scene.background = new THREE.Color(floorProfile.colors.fogHex);
    if (scene.fog instanceof THREE.FogExp2) {
      scene.fog.color.set(floorProfile.colors.fogHex);
    }
    const stoneTint =
      floorProfile.floor === 0
        ? '#ffffff'
        : floorProfile.direction === 'up'
          ? '#fff6e8'
          : floorProfile.floor <= -6
            ? '#ead6d2'
            : '#dbe9f0';
    mats.wall.color.set(stoneTint);
    mats.floor.color.set(stoneTint);
  }, [floorProfile, hellActive, mats.floor, mats.wall, scene]);

  const [loadedKeys, setLoadedKeys] = useState<string[]>(() => ['0_0_0']);

  useEffect(() => {
    const desired = getStreamedRoomKeys(playerCx, playerFloor, playerCz, RENDER_RADIUS);
    const desiredSet = new Set(desired.map((d) => d.key));

    const centerKey = `${playerCx}_${playerFloor}_${playerCz}`;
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
  }, [playerCx, playerFloor, playerCz]);

  const layouts = useMemo(
    () =>
      loadedKeys.map((k) => {
        const [cx, floor, cz] = k.split('_').map(Number);
        return getChunkLayout(cx, cz, floor);
      }),
    [loadedKeys]
  );

  return (
    <group>
      <hemisphereLight
        args={[
          hellActive ? '#7a0d08' : floorProfile.colors.ambientHex,
          hellActive ? '#260303' : '#181322',
          hellActive ? 0.48 : floorProfile.rule === 'Dark' ? 0.05 : 0.17,
        ]}
      />

      <ActiveRoomLightingAndMysteries />

      {floorProfile.rule === 'Flood' && (
        <mesh
          geometry={floodWaterGeo}
          material={floodWaterMat}
          position={[playerCx * CHUNK_SIZE, playerFloor * WALL_HEIGHT + 0.14, playerCz * CHUNK_SIZE]}
          rotation={[-Math.PI / 2, 0, 0]}
          raycast={NO_RAYCAST}
        />
      )}

      {layouts.map((layout) => (
        <ChunkModule key={`${layout.cx}_${layout.floor}_${layout.cz}`} layout={layout} mats={mats} />
      ))}
    </group>
  );
}

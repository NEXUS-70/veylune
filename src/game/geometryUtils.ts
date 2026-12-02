import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _scale = new THREE.Vector3();
const _mat = new THREE.Matrix4();

/** Returns a non-indexed BufferGeometry containing only position, normal, and uv attributes. */
export function normalizeForMerge(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (!g.getAttribute('normal')) {
    g.computeVertexNormals();
  }
  if (!g.getAttribute('uv')) {
    const count = g.getAttribute('position').count;
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  for (const key of Object.keys(g.attributes)) {
    if (key !== 'position' && key !== 'normal' && key !== 'uv') {
      g.deleteAttribute(key);
    }
  }
  return g;
}

/** Collects transformed normalized BufferGeometries and merges them into a single geometry. */
export class GeoCollector {
  private parts: THREE.BufferGeometry[] = [];

  addMatrix(normalizedGeo: THREE.BufferGeometry, matrix: THREE.Matrix4): void {
    const clone = normalizedGeo.clone();
    clone.applyMatrix4(matrix);
    this.parts.push(clone);
  }

  addTRS(
    normalizedGeo: THREE.BufferGeometry,
    px: number,
    py: number,
    pz: number,
    rx = 0,
    ry = 0,
    rz = 0,
    sx = 1,
    sy = 1,
    sz = 1,
    parentMatrix?: THREE.Matrix4
  ): void {
    _pos.set(px, py, pz);
    _euler.set(rx, ry, rz, 'XYZ');
    _quat.setFromEuler(_euler);
    _scale.set(sx, sy, sz);
    _mat.compose(_pos, _quat, _scale);
    if (parentMatrix) {
      _mat.premultiply(parentMatrix);
    }
    this.addMatrix(normalizedGeo, _mat);
  }

  build(): THREE.BufferGeometry | null {
    if (this.parts.length === 0) return null;
    const merged =
      this.parts.length === 1 ? this.parts[0] : mergeGeometries(this.parts, false);
    if (this.parts.length > 1) {
      for (let i = 0; i < this.parts.length; i++) {
        this.parts[i].dispose();
      }
    }
    this.parts.length = 0;
    if (merged) {
      merged.computeBoundingBox();
      merged.computeBoundingSphere();
    }
    return merged ?? null;
  }
}

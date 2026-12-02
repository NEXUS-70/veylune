import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { getLoreChunkCacheSize } from '../lib/lore';
import { perfMetrics } from '../lib/perfMetrics';
import { getLayoutCacheSize } from '../lib/world';

const lightCounts = { active: 0, total: 0 };

function countLightVisitor(obj: THREE.Object3D) {
  if ((obj as THREE.Light).isLight) {
    lightCounts.total += 1;
    if (obj.visible && (obj as THREE.Light).intensity > 0) {
      lightCounts.active += 1;
    }
  }
}

/**
 * Samples WebGL render stats, FPS, scene light counts, and cache sizes when F3 debug overlay is open.
 * Resets gl.info before EffectComposer (priority -1) and reads totals after (priority 10).
 */
export function DebugProbe() {
  const { gl, scene } = useThree();
  const timingRef = useRef({ frames: 0, elapsed: 0 });

  useEffect(() => {
    const prevAutoReset = gl.info.autoReset;
    gl.info.autoReset = false;
    return () => {
      gl.info.autoReset = prevAutoReset;
    };
  }, [gl]);

  useFrame(() => {
    gl.info.reset();
  }, -1);

  useFrame((_, delta) => {
    const t = timingRef.current;
    t.frames += 1;
    t.elapsed += delta;

    perfMetrics.drawCalls = gl.info.render.calls;
    perfMetrics.triangles = gl.info.render.triangles;
    perfMetrics.geometries = gl.info.memory.geometries;
    perfMetrics.textures = gl.info.memory.textures;
    perfMetrics.dpr = gl.getPixelRatio();

    if (t.elapsed >= 0.25) {
      perfMetrics.fps = Math.round(t.frames / t.elapsed);
      perfMetrics.frameMs = Number(((t.elapsed / t.frames) * 1000).toFixed(1));
      t.frames = 0;
      t.elapsed = 0;

      lightCounts.active = 0;
      lightCounts.total = 0;
      scene.traverse(countLightVisitor);
      perfMetrics.activeLights = lightCounts.active;
      perfMetrics.totalLights = lightCounts.total;
      perfMetrics.layoutCache = getLayoutCacheSize();
      perfMetrics.loreCache = getLoreChunkCacheSize();
    }
  }, 10);

  return null;
}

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
 * Reads gl.info at default priority 0 (holding the prior completed frame) before resetting for the next
 * frame, so R3F auto-render still runs when EffectComposer is disabled on Low preset.
 */
export function DebugProbe() {
  const { gl, scene } = useThree();
  const timingRef = useRef({ frames: 0, elapsed: 0, primed: false });

  useEffect(() => {
    const prevAutoReset = gl.info.autoReset;
    gl.info.autoReset = false;
    timingRef.current.primed = false;
    return () => {
      gl.info.autoReset = prevAutoReset;
    };
  }, [gl]);

  useFrame((_, delta) => {
    const t = timingRef.current;
    t.frames += 1;
    t.elapsed += delta;

    if (t.primed) {
      perfMetrics.drawCalls = gl.info.render.calls;
      perfMetrics.triangles = gl.info.render.triangles;
    } else {
      t.primed = true;
    }
    gl.info.reset();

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
  });

  return null;
}

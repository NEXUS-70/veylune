/** Mutable per-frame telemetry buffer read by DebugOverlay at 4 Hz to avoid React re-renders. */
export interface PerfMetrics {
  fps: number;
  frameMs: number;
  drawCalls: number;
  triangles: number;
  activeLights: number;
  totalLights: number;
  geometries: number;
  textures: number;
  dpr: number;
  layoutCache: number;
  loreCache: number;
}

export const perfMetrics: PerfMetrics = {
  fps: 0,
  frameMs: 0,
  drawCalls: 0,
  triangles: 0,
  activeLights: 0,
  totalLights: 0,
  geometries: 0,
  textures: 0,
  dpr: 1,
  layoutCache: 0,
  loreCache: 0,
};

import { useEffect, useState } from 'react';
import { perfMetrics, type PerfMetrics } from '../lib/perfMetrics';
import { useVeyluneStore } from '../store/useVeyluneStore';

interface OverlaySnapshot extends PerfMetrics {
  letters: number;
  editedBooks: number;
  worldStates: number;
  chunkX: number;
  chunkZ: number;
}

function readSnapshot(): OverlaySnapshot {
  const s = useVeyluneStore.getState();
  return {
    ...perfMetrics,
    letters: s.letters.length,
    editedBooks: Object.keys(s.editedBooks).length,
    worldStates: Object.keys(s.extinguishedLights).length + Object.keys(s.openDrawers).length,
    chunkX: s.currentChunk[0],
    chunkZ: s.currentChunk[1],
  };
}

/** Toggleable F3 performance and cache overlay reused across all verification gates. */
export function DebugOverlay() {
  const open = useVeyluneStore((s) => s.debugOverlayOpen);
  const toggleDebugOverlay = useVeyluneStore((s) => s.toggleDebugOverlay);
  const [snap, setSnap] = useState<OverlaySnapshot>(readSnapshot);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'F3' || e.key === 'F3') {
        e.preventDefault();
        toggleDebugOverlay();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [toggleDebugOverlay]);

  useEffect(() => {
    if (!open) return;
    setSnap(readSnapshot());
    const id = window.setInterval(() => {
      setSnap(readSnapshot());
    }, 250);
    return () => window.clearInterval(id);
  }, [open]);

  if (!open) return null;

  return (
    <aside
      aria-label="Debug performance overlay"
      data-testid="debug-overlay"
      className="pointer-events-none absolute top-4 right-4 z-30 min-w-[232px] rounded-xs border border-[#9e8244]/40 bg-[#07050b]/85 px-3.5 py-2.5 font-mono text-[11px] leading-relaxed text-[#ebe2cf] backdrop-blur-xs"
    >
      <div className="mb-1 flex items-center justify-between border-b border-[#9e8244]/25 pb-1 text-[10px] tracking-[0.2em] text-[#b39552] uppercase">
        <span>Debug [F3]</span>
        <span>
          C({snap.chunkX}, {snap.chunkZ})
        </span>
      </div>
      <div className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 tabular-nums">
        <span className="text-[#8e8299]">FPS</span>
        <span className="text-right text-[#c9aa63]">
          {snap.fps} ({snap.frameMs} ms · dpr {snap.dpr.toFixed(2)})
        </span>
        <span className="text-[#8e8299]">Draws</span>
        <span className="text-right">{snap.drawCalls}</span>
        <span className="text-[#8e8299]">Tris</span>
        <span className="text-right">{snap.triangles.toLocaleString()}</span>
        <span className="text-[#8e8299]">Lights</span>
        <span className="text-right">
          {snap.activeLights} / {snap.totalLights}
        </span>
        <span className="text-[#8e8299]">Caches</span>
        <span className="text-right">
          room:{snap.layoutCache} lore:{snap.loreCache}
        </span>
        <span className="text-[#8e8299]">World</span>
        <span className="text-right">
          ltr:{snap.letters} bk:{snap.editedBooks} st:{snap.worldStates}
        </span>
        <span className="text-[#8e8299]">GPU</span>
        <span className="text-right">
          geo:{snap.geometries} tex:{snap.textures}
        </span>
      </div>
    </aside>
  );
}

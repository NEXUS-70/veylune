import { useEffect, useState } from 'react';
import {
  getAudioDebugState,
  playSpatialTestTone,
  type AudioDebugState,
} from '../audio/audioEngine';
import { perfMetrics, type PerfMetrics } from '../lib/perfMetrics';
import { getSurfaceAt, type SurfaceKind } from '../lib/world';
import { useVeyluneStore } from '../store/useVeyluneStore';

interface OverlaySnapshot extends PerfMetrics {
  letters: number;
  editedBooks: number;
  worldStates: number;
  chunkX: number;
  chunkZ: number;
  surface: SurfaceKind;
  noise: number;
  audio: AudioDebugState;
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
    surface: getSurfaceAt(s.playerCoords[0], s.playerCoords[1]),
    noise: s.noise,
    audio: getAudioDebugState(),
  };
}

/** Toggleable F3 performance and cache overlay reused across all verification gates. */
export function DebugOverlay() {
  const open = useVeyluneStore((s) => s.debugOverlayOpen);
  const toggleDebugOverlay = useVeyluneStore((s) => s.toggleDebugOverlay);
  const audioMuted = useVeyluneStore((s) => s.audioMuted);
  const masterVolume = useVeyluneStore((s) => s.masterVolume);
  const toggleAudioMuted = useVeyluneStore((s) => s.toggleAudioMuted);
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
        <span className="text-[#8e8299]">Audio</span>
        <span className="text-right">
          {snap.audio.contextState} · {snap.audio.activeVoices}/{snap.audio.maxVoices}
          {audioMuted ? ' (muted)' : ` · ${Math.round(masterVolume * 100)}%`}
        </span>
        <span className="text-[#8e8299]">Room</span>
        <span className="text-right" data-testid="debug-room-tone">
          {snap.audio.roomTone} ({snap.audio.roomArchetype})
          {snap.audio.roomToneCrossfading ? ' · xfade' : snap.audio.roomToneActive ? ' · live' : ''}
        </span>
        <span className="text-[#8e8299]">Step/Candle</span>
        <span className="text-right" data-testid="debug-surface-candle">
          {snap.surface}
          {snap.audio.lastFootstepGait ? ` (${snap.audio.lastFootstepGait})` : ''} ·{' '}
          {snap.audio.candleLit
            ? snap.audio.candleDroneActive
              ? 'drone'
              : 'lit'
            : 'out'}
        </span>
        <span className="text-[#8e8299]">Noise</span>
        <span className="text-right" data-testid="debug-noise">
          {snap.noise.toFixed(2)}
        </span>
      </div>
      <div className="pointer-events-auto mt-2 flex items-center justify-end gap-1.5 border-t border-[#9e8244]/20 pt-1.5 text-[10px]">
        <button
          type="button"
          data-testid="audio-tone-left"
          onClick={() => {
            playSpatialTestTone({ sideOffset: -2.4, frequency: 392 });
            setSnap(readSnapshot());
          }}
          className="cursor-pointer rounded-xs border border-[#9e8244]/40 bg-[#14101d] px-1.5 py-0.5 text-[#d8c8a2] hover:border-[#c9aa63] hover:text-[#fff3d6]"
        >
          Tone L
        </button>
        <button
          type="button"
          data-testid="audio-tone-right"
          onClick={() => {
            playSpatialTestTone({ sideOffset: 2.4, frequency: 493.88 });
            setSnap(readSnapshot());
          }}
          className="cursor-pointer rounded-xs border border-[#9e8244]/40 bg-[#14101d] px-1.5 py-0.5 text-[#d8c8a2] hover:border-[#c9aa63] hover:text-[#fff3d6]"
        >
          Tone R
        </button>
        <button
          type="button"
          data-testid="audio-mute-toggle"
          onClick={() => toggleAudioMuted()}
          className="cursor-pointer rounded-xs border border-[#9e8244]/40 bg-[#14101d] px-1.5 py-0.5 text-[#d8c8a2] hover:border-[#c9aa63] hover:text-[#fff3d6]"
        >
          {audioMuted ? 'Unmute' : 'Mute'}
        </button>
      </div>
    </aside>
  );
}

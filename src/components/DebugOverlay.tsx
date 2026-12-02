import { useEffect, useState } from 'react';
import {
  getAudioDebugState,
  playSpatialTestTone,
  type AudioDebugState,
} from '../audio/audioEngine';
import {
  DIRECTOR_MAX_TOKENS,
  HELL_MIN_SESSION_SEC,
  getKnobsForScareIntensity,
  type ActiveHaunting,
  type DirectorCooldowns,
  type DirectorEventLogEntry,
  type DirectorSignalSummary,
  type DirectorState,
  type Tier4EventKind,
} from '../lib/dreadDirector';
import { perfMetrics, type PerfMetrics } from '../lib/perfMetrics';
import type { ActiveStillReader } from '../lib/stillReaders';
import type { ContactResolutionOutcome } from '../lib/wards';
import { getFloorProfile, getFloorSummaryTag } from '../lib/floorProfile';
import { getEchoRoomAt, getSeventhFloorLandmark } from '../lib/landmarks';
import { getSurfaceAt, type SurfaceKind } from '../lib/world';
import { useVeyluneStore } from '../store/useVeyluneStore';

const DIRECTOR_STATES: DirectorState[] = ['Calm', 'Unease', 'Stalk', 'Peak', 'Relief'];

interface OverlaySnapshot extends PerfMetrics {
  letters: number;
  editedBooks: number;
  worldStates: number;
  chunkX: number;
  floor: number;
  chunkZ: number;
  surface: SurfaceKind;
  noise: number;
  audio: AudioDebugState;
  dread: number;
  directorState: DirectorState;
  directorTokens: number;
  directorCooldowns: DirectorCooldowns;
  directorSignals: DirectorSignalSummary;
  directorEvents: DirectorEventLogEntry[];
  directorSessionTimeSec: number;
  directorStateTimeSec: number;
  activeHaunting: ActiveHaunting | null;
  activeStillReader: ActiveStillReader | null;
  hellActive: boolean;
  lastDirectorEvent: string | null;
  directorHushActive: boolean;
  directorAmbienceDuck: number;
  directorFakeoutCount: number;
  directorReliefCueCount: number;
  directorTier4Count: number;
  directorPitySec: number;
  lastContactCue: Tier4EventKind | null;
  lastContactOutcome: ContactResolutionOutcome | null;
}

function formatCooldowns(cd: DirectorCooldowns): string {
  const parts: string[] = [];
  if (cd.tier1 > 0) parts.push(`T1:${Math.ceil(cd.tier1)}s`);
  if (cd.tier2 > 0) parts.push(`T2:${Math.ceil(cd.tier2)}s`);
  if (cd.tier3 > 0) parts.push(`T3:${Math.ceil(cd.tier3)}s`);
  if (cd.tier4 > 0) parts.push(`T4:${Math.ceil(cd.tier4)}s`);
  if (cd.hell > 0) parts.push(`Hell:${Math.ceil(cd.hell)}s`);
  if (cd.postPeakContact > 0) parts.push(`PostPeak:${Math.ceil(cd.postPeakContact)}s`);
  return parts.length > 0 ? parts.join(' ') : 'ready';
}

function formatSignalFlags(sig: DirectorSignalSummary): string {
  const tags: string[] = [sig.roomLit ? 'lit' : sig.roomDark ? 'dark-room' : 'unlit'];
  if (sig.seated) tags.push('seated');
  if (sig.sprinting) tags.push('sprint');
  if (sig.candleDark) tags.push('no-candle');
  if (sig.farFromLight) tags.push('>12m');
  if (sig.quietTimeActive) tags.push('quiet');
  return tags.join(' · ');
}

function formatHellStatus(snap: OverlaySnapshot): string {
  if (snap.hellActive) return 'ACTIVE';
  if (snap.directorSessionTimeSec < HELL_MIN_SESSION_SEC) {
    const rem = Math.ceil(HELL_MIN_SESSION_SEC - snap.directorSessionTimeSec);
    return `locked (${rem}s to 12m)`;
  }
  if (snap.directorCooldowns.hell > 0) {
    return `cd ${Math.ceil(snap.directorCooldowns.hell)}s`;
  }
  return 'ready (Peak/rule)';
}

function readSnapshot(): OverlaySnapshot {
  const s = useVeyluneStore.getState();
  return {
    ...perfMetrics,
    letters: s.letters.length,
    editedBooks: Object.keys(s.editedBooks).length,
    worldStates: Object.keys(s.extinguishedLights).length + Object.keys(s.openDrawers).length,
    chunkX: s.currentChunk[0],
    floor: s.currentFloor,
    chunkZ: s.currentChunk[1],
    surface: getSurfaceAt(s.playerCoords[0], s.playerCoords[1], s.currentFloor),
    noise: s.noise,
    audio: getAudioDebugState(),
    dread: s.dread,
    directorState: s.directorState,
    directorTokens: s.directorTokens,
    directorCooldowns: s.directorCooldowns,
    directorSignals: s.directorSignals,
    directorEvents: s.directorEvents,
    directorSessionTimeSec: s.directorSessionTimeSec,
    directorStateTimeSec: s.directorStateTimeSec,
    activeHaunting: s.activeHaunting,
    activeStillReader: s.activeStillReader,
    hellActive: s.hellActive,
    lastDirectorEvent: s.lastDirectorEvent,
    directorHushActive: s.directorHushActive,
    directorAmbienceDuck: s.directorAmbienceDuck,
    directorFakeoutCount: s.directorFakeoutCount,
    directorReliefCueCount: s.directorReliefCueCount,
    directorTier4Count: s.directorTier4Count,
    directorPitySec: s.directorPitySec,
    lastContactCue: s.lastContactCue,
    lastContactOutcome: s.lastContactOutcome,
  };
}

/** Toggleable F3 performance and cache overlay reused across all verification gates. */
export function DebugOverlay() {
  const open = useVeyluneStore((s) => s.debugOverlayOpen);
  const toggleDebugOverlay = useVeyluneStore((s) => s.toggleDebugOverlay);
  const audioMuted = useVeyluneStore((s) => s.audioMuted);
  const masterVolume = useVeyluneStore((s) => s.masterVolume);
  const toggleAudioMuted = useVeyluneStore((s) => s.toggleAudioMuted);
  const scareIntensity = useVeyluneStore((s) => s.scareIntensity);
  const accessKnobs = getKnobsForScareIntensity(scareIntensity);
  const forceDirectorState = useVeyluneStore((s) => s.forceDirectorState);
  const [snap, setSnap] = useState<OverlaySnapshot>(readSnapshot);
  const floorProfile = getFloorProfile(snap.floor);
  const landmark = getSeventhFloorLandmark(snap.floor);
  const echoRoom = getEchoRoomAt(snap.chunkX, snap.floor, snap.chunkZ);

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
          C({snap.chunkX}, {snap.floor}, {snap.chunkZ})
        </span>
      </div>
      <div className="mb-1 text-[10px] text-[#9c92a6]" data-testid="debug-floor-profile">
        F{snap.floor}: {getFloorSummaryTag(snap.floor)}
        {landmark ? ` · [${landmark.title}]` : ''}
        {echoRoom ? ` · Echo: ${echoRoom.title}` : ''}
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
          {snap.audio.ambienceDuck < 0.99
            ? ` · duck ${Math.round(snap.audio.ambienceDuck * 100)}%`
            : ''}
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
        <span className="text-[#8e8299]">Dread</span>
        <span className="text-right text-[#c9aa63]" data-testid="debug-dread">
          {snap.directorState} ({snap.directorStateTimeSec}s){snap.directorHushActive ? ' · HUSH' : ''}{' '}
          · {snap.dread.toFixed(1)} ({snap.directorSignals.netPerSec >= 0 ? '+' : ''}
          {snap.directorSignals.netPerSec.toFixed(1)}/s · base {snap.directorSignals.minDread.toFixed(0)})
        </span>
        <span className="text-[#8e8299]">Depth</span>
        <span className="text-right" data-testid="debug-depth-feel">
          {floorProfile.direction} · base {snap.directorSignals.minDread.toFixed(0)}/25 · ltr{' '}
          {Math.round(floorProfile.letterRarityMultiplier * 100)}% · ward x
          {floorProfile.wardPowerMultiplier.toFixed(2)}
        </span>
        <span className="text-[#8e8299]">Tokens</span>
        <span className="text-right" data-testid="debug-director-tokens">
          {snap.directorTokens} / {DIRECTOR_MAX_TOKENS}
        </span>
        <span className="text-[#8e8299]">Cooldowns</span>
        <span className="text-right" data-testid="debug-director-cooldowns">
          {formatCooldowns(snap.directorCooldowns)}
        </span>
        <span className="text-[#8e8299]">Signals</span>
        <span className="text-right" data-testid="debug-director-signals">
          {formatSignalFlags(snap.directorSignals)}
        </span>
        <span className="text-[#8e8299]">Haunt</span>
        <span className="text-right" data-testid="debug-haunting">
          {snap.activeStillReader
            ? `T3 still (${snap.activeStillReader.variant}) ${snap.activeStillReader.distanceM.toFixed(1)}m ${
                snap.activeStillReader.archivistCalmed
                  ? 'CALMED'
                  : snap.activeStillReader.frozen
                    ? 'FROZEN'
                    : snap.activeStillReader.variant === 'seated'
                      ? 'TURN'
                      : snap.activeStillReader.variant === 'hanging'
                        ? 'SWAY'
                        : 'CREEP'
              }`
            : snap.activeHaunting
              ? `T${snap.activeHaunting.tier} ${snap.activeHaunting.kind}${snap.activeHaunting.kind === 'eyes' ? ' (async)' : ''}${snap.activeHaunting.lookedAt ? ' (seen)' : ''}`
              : 'none'}
        </span>
        <span className="text-[#8e8299]">Hell</span>
        <span
          className={`text-right ${snap.hellActive ? 'text-[#ff6b4a]' : ''}`}
          data-testid="debug-hell"
        >
          {formatHellStatus(snap)}
        </span>
        <span className="text-[#8e8299]">Last Cue</span>
        <span className="text-right" data-testid="debug-director-last-event">
          {snap.lastDirectorEvent ?? 'none'} (sfx:{snap.audio.directorSfxCount} · fake:{snap.directorFakeoutCount} · rel:{snap.directorReliefCueCount})
        </span>
        <span className="text-[#8e8299]">Contact</span>
        <span className="text-right" data-testid="debug-contact">
          T4:{snap.directorTier4Count} · pity {snap.directorPitySec}s ·{' '}
          {snap.lastContactCue === 'tier4_ward_saved'
            ? `tier4_ward_saved (${snap.lastContactOutcome ?? 'softened'})`
            : snap.lastContactCue === 'tier4_contact'
              ? `tier4_contact (${snap.lastContactOutcome ?? 'full'})`
              : 'none'}
        </span>
        <span className="text-[#8e8299]">Access</span>
        <span className="text-right" data-testid="debug-access">
          {scareIntensity} (gain x{accessKnobs.dreadGainMultiplier} · contact {Math.round(accessKnobs.contactChance * 100)}%)
        </span>
      </div>
      {snap.directorEvents.length > 0 && (
        <div
          data-testid="debug-director-events"
          className="pointer-events-auto mt-1.5 max-h-16 overflow-y-auto border-t border-[#9e8244]/20 pt-1 text-[10px] leading-tight text-[#b7ab96]"
        >
          {snap.directorEvents.slice(-10).map((ev, i) => (
            <div key={`${ev.timeSec}_${i}`} className="truncate">
              [{ev.timeSec.toFixed(0)}s] {ev.message}
            </div>
          ))}
        </div>
      )}
      <div className="pointer-events-auto mt-1.5 flex flex-wrap items-center justify-end gap-1 border-t border-[#9e8244]/20 pt-1.5 text-[10px]">
        {DIRECTOR_STATES.map((st) => (
          <button
            key={st}
            type="button"
            data-testid={`force-state-${st}`}
            onClick={() => {
              forceDirectorState(st);
              setSnap(readSnapshot());
            }}
            className={`cursor-pointer rounded-xs border px-1.5 py-0.5 ${
              snap.directorState === st
                ? 'border-[#c9aa63] bg-[#2a1f36] text-[#fff3d6]'
                : 'border-[#9e8244]/40 bg-[#14101d] text-[#d8c8a2] hover:border-[#c9aa63] hover:text-[#fff3d6]'
            }`}
          >
            {st}
          </button>
        ))}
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

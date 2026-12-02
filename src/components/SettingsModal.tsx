import type { ScareIntensity } from '../lib/dreadDirector';
import type { QualityPreset } from '../lib/fireQuality';
import type { HintStrength } from '../lib/ledger';
import { useVeyluneStore } from '../store/useVeyluneStore';

function relockCanvas() {
  const canvas = document.querySelector('canvas');
  if (canvas && typeof canvas.requestPointerLock === 'function') {
    Promise.resolve(canvas.requestPointerLock()).catch(() => {});
  }
}

const INTENSITY_OPTIONS: Array<{ value: ScareIntensity; label: string; desc: string }> = [
  { value: 'off', label: 'Off', desc: 'No scares or dread buildup; quiet exploration.' },
  { value: 'gentle', label: 'Gentle', desc: '0% contact scares, 0.6x dread gain.' },
  { value: 'full', label: 'Full', desc: 'Intended pacing (30% contact risk, 1.0x dread).' },
];

/** Accessibility & audio settings modal (Phase 1 v1). */
export function SettingsModal() {
  const settingsOpen = useVeyluneStore((s) => s.settingsOpen);
  const setSettingsOpen = useVeyluneStore((s) => s.setSettingsOpen);

  const scareIntensity = useVeyluneStore((s) => s.scareIntensity);
  const setScareIntensity = useVeyluneStore((s) => s.setScareIntensity);
  const photosensitivityMode = useVeyluneStore((s) => s.photosensitivityMode);
  const setPhotosensitivityMode = useVeyluneStore((s) => s.setPhotosensitivityMode);
  const reduceHeadBob = useVeyluneStore((s) => s.reduceHeadBob);
  const setReduceHeadBob = useVeyluneStore((s) => s.setReduceHeadBob);
  const whisperSubtitles = useVeyluneStore((s) => s.whisperSubtitles);
  const setWhisperSubtitles = useVeyluneStore((s) => s.setWhisperSubtitles);
  const hintStrength = useVeyluneStore((s) => s.hintStrength);
  const setHintStrength = useVeyluneStore((s) => s.setHintStrength);
  const qualityPreset = useVeyluneStore((s) => s.qualityPreset);
  const setQualityPreset = useVeyluneStore((s) => s.setQualityPreset);

  const masterVolume = useVeyluneStore((s) => s.masterVolume);
  const setMasterVolume = useVeyluneStore((s) => s.setMasterVolume);
  const sfxVolume = useVeyluneStore((s) => s.sfxVolume);
  const setSfxVolume = useVeyluneStore((s) => s.setSfxVolume);
  const ambienceVolume = useVeyluneStore((s) => s.ambienceVolume);
  const setAmbienceVolume = useVeyluneStore((s) => s.setAmbienceVolume);
  const audioMuted = useVeyluneStore((s) => s.audioMuted);
  const toggleAudioMuted = useVeyluneStore((s) => s.toggleAudioMuted);

  if (!settingsOpen) return null;

  const handleClose = (resumeLock: boolean) => {
    setSettingsOpen(false);
    if (resumeLock) relockCanvas();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#040308]/85 p-4 backdrop-blur-xs"
      data-testid="settings-modal"
      onClick={() => handleClose(false)}
    >
      <div
        className="w-full max-w-md rounded-xs border border-[#9e8244]/50 bg-[#0b0812] p-6 text-[#ebe2cf] shadow-[0_24px_80px_rgba(0,0,0,0.95)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between border-b border-[#9e8244]/30 pb-3">
          <div>
            <p className="font-serif text-[10px] tracking-[0.26em] text-[#b39552] uppercase">
              Veylune · Comfort & Audio
            </p>
            <h2 className="font-serif text-xl font-normal text-[#f2ead9]">Settings</h2>
          </div>
          <button
            type="button"
            onClick={() => handleClose(false)}
            className="rounded-xs border border-[#9e8244]/40 px-2.5 py-1 font-mono text-xs text-[#c9aa63] hover:bg-[#9e8244]/15"
          >
            Esc
          </button>
        </div>

        <div className="space-y-4 text-xs">
          <div>
            <span className="mb-1.5 block font-serif tracking-[0.18em] text-[#c9aa63] uppercase">
              Scare Intensity
            </span>
            <div className="grid grid-cols-3 gap-2">
              {INTENSITY_OPTIONS.map((opt) => {
                const active = scareIntensity === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    data-testid={`intensity-${opt.value}`}
                    onClick={() => setScareIntensity(opt.value)}
                    className={`rounded-xs border px-2 py-1.5 font-serif tracking-wider uppercase transition-colors ${
                      active
                        ? 'border-[#d4b468] bg-[#9e8244]/25 text-[#f4ecdc]'
                        : 'border-[#9e8244]/30 bg-[#07050c] text-[#a79c86] hover:border-[#9e8244]/60'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
            <p className="mt-1.5 text-[11px] text-[#9c90a8]">
              {INTENSITY_OPTIONS.find((o) => o.value === scareIntensity)?.desc}
            </p>
          </div>

          <div className="space-y-2 border-t border-[#9e8244]/20 pt-3">
            <label className="flex cursor-pointer items-center justify-between gap-3">
              <div>
                <span className="block text-[#ebe2cf]">Photosensitivity mode</span>
                <span className="text-[11px] text-[#8e8299]">
                  Removes rapid fog, light flicker, and camera shake in intense events
                </span>
              </div>
              <input
                type="checkbox"
                checked={photosensitivityMode}
                onChange={(e) => setPhotosensitivityMode(e.target.checked)}
                className="h-4 w-4 accent-[#c9aa63]"
              />
            </label>

            <label className="flex cursor-pointer items-center justify-between gap-3">
              <div>
                <span className="block text-[#ebe2cf]">Reduce head bob</span>
                <span className="text-[11px] text-[#8e8299]">
                  Steadies camera motion while walking or breathing heavily
                </span>
              </div>
              <input
                type="checkbox"
                checked={reduceHeadBob}
                onChange={(e) => setReduceHeadBob(e.target.checked)}
                className="h-4 w-4 accent-[#c9aa63]"
              />
            </label>

            <label className="flex cursor-pointer items-center justify-between gap-3">
              <div>
                <span className="block text-[#ebe2cf]">Subtitles for whispers</span>
                <span className="text-[11px] text-[#8e8299]">
                  Displays brief captions for distant creaks, footsteps, and cues
                </span>
              </div>
              <input
                type="checkbox"
                checked={whisperSubtitles}
                onChange={(e) => setWhisperSubtitles(e.target.checked)}
                className="h-4 w-4 accent-[#c9aa63]"
              />
            </label>

            <div className="flex items-center justify-between gap-3 pt-1">
              <div>
                <span className="block text-[#ebe2cf]">Ledger hint strength</span>
                <span className="text-[11px] text-[#8e8299]">
                  Off, soft directional nudges, or explicit coordinates
                </span>
              </div>
              <div className="flex gap-1">
                {(['off', 'soft', 'strong'] as HintStrength[]).map((h) => (
                  <button
                    key={h}
                    type="button"
                    data-testid={`settings-hint-${h}`}
                    onClick={() => setHintStrength(h)}
                    className={`rounded-xs border px-2 py-0.5 font-mono text-[11px] uppercase ${
                      hintStrength === h
                        ? 'border-[#d4b468] bg-[#9e8244]/25 text-[#f4ecdc]'
                        : 'border-[#9e8244]/30 bg-[#07050c] text-[#a79c86]'
                    }`}
                  >
                    {h}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 pt-1">
              <div>
                <span className="block text-[#ebe2cf]">Visual quality</span>
                <span className="text-[11px] text-[#8e8299]">
                  Low disables heat haze and reduces fire particles
                </span>
              </div>
              <div className="flex gap-1">
                {(['low', 'medium', 'high'] as QualityPreset[]).map((q) => (
                  <button
                    key={q}
                    type="button"
                    data-testid={`settings-quality-${q}`}
                    onClick={() => setQualityPreset(q)}
                    className={`rounded-xs border px-2 py-0.5 font-mono text-[11px] uppercase ${
                      qualityPreset === q
                        ? 'border-[#d4b468] bg-[#9e8244]/25 text-[#f4ecdc]'
                        : 'border-[#9e8244]/30 bg-[#07050c] text-[#a79c86]'
                    }`}
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-2.5 border-t border-[#9e8244]/20 pt-3">
            <div className="flex items-center justify-between">
              <span className="font-serif tracking-[0.18em] text-[#c9aa63] uppercase">Audio</span>
              <button
                type="button"
                onClick={toggleAudioMuted}
                className="rounded-xs border border-[#9e8244]/35 px-2 py-0.5 font-mono text-[11px] text-[#d6c8ad] hover:bg-[#9e8244]/15"
              >
                {audioMuted ? 'Unmute' : 'Mute all'}
              </button>
            </div>

            <label className="grid grid-cols-[76px_1fr_36px] items-center gap-2">
              <span className="text-[#a79c86]">Master</span>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(masterVolume * 100)}
                onChange={(e) => setMasterVolume(Number(e.target.value) / 100)}
                className="accent-[#c9aa63]"
              />
              <span className="text-right font-mono text-[11px]">
                {Math.round(masterVolume * 100)}%
              </span>
            </label>

            <label className="grid grid-cols-[76px_1fr_36px] items-center gap-2">
              <span className="text-[#a79c86]">SFX</span>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(sfxVolume * 100)}
                onChange={(e) => setSfxVolume(Number(e.target.value) / 100)}
                className="accent-[#c9aa63]"
              />
              <span className="text-right font-mono text-[11px]">
                {Math.round(sfxVolume * 100)}%
              </span>
            </label>

            <label className="grid grid-cols-[76px_1fr_36px] items-center gap-2">
              <span className="text-[#a79c86]">Ambience</span>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(ambienceVolume * 100)}
                onChange={(e) => setAmbienceVolume(Number(e.target.value) / 100)}
                className="accent-[#c9aa63]"
              />
              <span className="text-right font-mono text-[11px]">
                {Math.round(ambienceVolume * 100)}%
              </span>
            </label>
          </div>
        </div>

        <div className="mt-5 flex justify-end gap-2 border-t border-[#9e8244]/20 pt-3">
          <button
            type="button"
            onClick={() => handleClose(true)}
            className="rounded-xs border border-[#c9aa63]/60 bg-[#9e8244]/20 px-4 py-1.5 font-serif text-xs tracking-[0.18em] text-[#f0e7d5] uppercase hover:bg-[#9e8244]/35"
          >
            Return to Library
          </button>
        </div>
      </div>
    </div>
  );
}

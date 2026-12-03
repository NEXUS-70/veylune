import { useEffect, useState } from 'react';
import type { ScareIntensity } from '../lib/dreadDirector';
import type { QualityPreset } from '../lib/fireQuality';
import type { HintStrength } from '../lib/ledger';
import {
  FOV_MAX,
  FOV_MIN,
  KEYBIND_ACTIONS,
  KEYBIND_LABELS,
  SENSITIVITY_MAX,
  SENSITIVITY_MIN,
  formatKeyLabel,
  type KeybindAction,
} from '../lib/uxAccess';
import {
  fetchFlaggedModerationItems,
  reviewFlaggedContent,
  type ModerationQueueItem,
} from '../lib/supabase';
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
  const fov = useVeyluneStore((s) => s.fov);
  const setFov = useVeyluneStore((s) => s.setFov);
  const mouseSensitivity = useVeyluneStore((s) => s.mouseSensitivity);
  const setMouseSensitivity = useVeyluneStore((s) => s.setMouseSensitivity);
  const monoAudio = useVeyluneStore((s) => s.monoAudio);
  const setMonoAudioEnabled = useVeyluneStore((s) => s.setMonoAudioEnabled);
  const adaptiveResolution = useVeyluneStore((s) => s.adaptiveResolution);
  const setAdaptiveResolution = useVeyluneStore((s) => s.setAdaptiveResolution);
  const analyticsEnabled = useVeyluneStore((s) => s.analyticsEnabled);
  const setAnalyticsOptIn = useVeyluneStore((s) => s.setAnalyticsOptIn);
  const keybinds = useVeyluneStore((s) => s.keybinds);
  const rebindControl = useVeyluneStore((s) => s.rebindControl);
  const resetKeybinds = useVeyluneStore((s) => s.resetKeybinds);

  const [controlsOpen, setControlsOpen] = useState(false);
  const [capturingAction, setCapturingAction] = useState<KeybindAction | null>(null);

  const masterVolume = useVeyluneStore((s) => s.masterVolume);
  const setMasterVolume = useVeyluneStore((s) => s.setMasterVolume);
  const sfxVolume = useVeyluneStore((s) => s.sfxVolume);
  const setSfxVolume = useVeyluneStore((s) => s.setSfxVolume);
  const ambienceVolume = useVeyluneStore((s) => s.ambienceVolume);
  const setAmbienceVolume = useVeyluneStore((s) => s.setAmbienceVolume);
  const audioMuted = useVeyluneStore((s) => s.audioMuted);
  const toggleAudioMuted = useVeyluneStore((s) => s.toggleAudioMuted);
  const letters = useVeyluneStore((s) => s.letters);
  const hideLetterById = useVeyluneStore((s) => s.hideLetterById);

  const [reviewOpen, setReviewOpen] = useState(false);
  const [queue, setQueue] = useState<ModerationQueueItem[]>([]);
  const [reviewMsg, setReviewMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!settingsOpen || !reviewOpen) return;
    let active = true;
    fetchFlaggedModerationItems(letters).then((items) => {
      if (active) setQueue(items);
    });
    return () => {
      active = false;
    };
  }, [settingsOpen, reviewOpen, letters]);

  useEffect(() => {
    if (!capturingAction) return;
    const onCaptureKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === 'Escape') {
        setCapturingAction(null);
        return;
      }
      rebindControl(capturingAction, e.code);
      setCapturingAction(null);
    };
    window.addEventListener('keydown', onCaptureKey, true);
    return () => window.removeEventListener('keydown', onCaptureKey, true);
  }, [capturingAction, rebindControl]);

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
        className="max-h-[88vh] w-full max-w-md overflow-y-auto rounded-xs border border-[#9e8244]/50 bg-[#0b0812] p-6 text-[#ebe2cf] shadow-[0_24px_80px_rgba(0,0,0,0.95)]"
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

            <label className="flex cursor-pointer items-center justify-between gap-3">
              <div>
                <span className="block text-[#ebe2cf]">Optional anonymous metrics</span>
                <span className="text-[11px] text-[#8e8299]">
                  Times session length & milestones only; zero personal data stored
                </span>
              </div>
              <input
                type="checkbox"
                data-testid="settings-analytics-optin"
                checked={analyticsEnabled}
                onChange={(e) => setAnalyticsOptIn(e.target.checked)}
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

            <label className="grid grid-cols-[110px_1fr_42px] items-center gap-2 pt-1">
              <span className="text-[#ebe2cf]">Field of view</span>
              <input
                type="range"
                data-testid="settings-fov"
                min={FOV_MIN}
                max={FOV_MAX}
                step={1}
                value={fov}
                onChange={(e) => setFov(Number(e.target.value))}
                className="accent-[#c9aa63]"
              />
              <span className="text-right font-mono text-[11px]">{fov}°</span>
            </label>

            <label className="grid grid-cols-[110px_1fr_42px] items-center gap-2">
              <span className="text-[#ebe2cf]">Sensitivity</span>
              <input
                type="range"
                data-testid="settings-sensitivity"
                min={Math.round(SENSITIVITY_MIN * 100)}
                max={Math.round(SENSITIVITY_MAX * 100)}
                step={5}
                value={Math.round(mouseSensitivity * 100)}
                onChange={(e) => setMouseSensitivity(Number(e.target.value) / 100)}
                className="accent-[#c9aa63]"
              />
              <span className="text-right font-mono text-[11px]">
                {mouseSensitivity.toFixed(2)}x
              </span>
            </label>

            <label className="flex cursor-pointer items-center justify-between gap-3 pt-1">
              <div>
                <span className="block text-[#ebe2cf]">Adaptive resolution</span>
                <span className="text-[11px] text-[#8e8299]">
                  Lowers render scale smoothly to hold target FPS
                </span>
              </div>
              <input
                type="checkbox"
                data-testid="settings-adaptive-res"
                checked={adaptiveResolution}
                onChange={(e) => setAdaptiveResolution(e.target.checked)}
                className="h-4 w-4 accent-[#c9aa63]"
              />
            </label>
          </div>

          <div className="space-y-2.5 border-t border-[#9e8244]/20 pt-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-serif tracking-[0.18em] text-[#c9aa63] uppercase">Audio</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  data-testid="settings-mono-audio"
                  onClick={() => setMonoAudioEnabled(!monoAudio)}
                  className={`rounded-xs border px-2 py-0.5 font-mono text-[11px] ${
                    monoAudio
                      ? 'border-[#d4b468] bg-[#9e8244]/25 text-[#f4ecdc]'
                      : 'border-[#9e8244]/35 text-[#a79c86]'
                  }`}
                >
                  {monoAudio ? 'Mono: ON' : 'Mono: OFF'}
                </button>
                <button
                  type="button"
                  onClick={toggleAudioMuted}
                  className="rounded-xs border border-[#9e8244]/35 px-2 py-0.5 font-mono text-[11px] text-[#d6c8ad] hover:bg-[#9e8244]/15"
                >
                  {audioMuted ? 'Unmute' : 'Mute all'}
                </button>
              </div>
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

          <div className="space-y-2 border-t border-[#9e8244]/20 pt-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-serif tracking-[0.18em] text-[#c9aa63] uppercase">
                Controls
              </span>
              <div className="flex items-center gap-2">
                {controlsOpen && (
                  <button
                    type="button"
                    data-testid="settings-reset-keys"
                    onClick={() => {
                      setCapturingAction(null);
                      resetKeybinds();
                    }}
                    className="rounded-xs border border-[#9e8244]/30 px-2 py-0.5 font-mono text-[10px] text-[#a79c86] hover:text-[#ebe2cf]"
                  >
                    Reset defaults
                  </button>
                )}
                <button
                  type="button"
                  data-testid="toggle-keybinds-panel"
                  onClick={() => {
                    setCapturingAction(null);
                    setControlsOpen((o) => !o);
                  }}
                  className="rounded-xs border border-[#9e8244]/35 px-2.5 py-1 font-mono text-[11px] text-[#d6c8ad] hover:bg-[#9e8244]/15"
                >
                  {controlsOpen ? 'Hide keys' : 'Remap keys'}
                </button>
              </div>
            </div>

            {controlsOpen && (
              <div
                data-testid="keybinds-editor"
                className="grid grid-cols-2 gap-1.5 rounded-xs border border-[#9e8244]/25 bg-[#07050c] p-2.5"
              >
                {KEYBIND_ACTIONS.map((action) => {
                  const waiting = capturingAction === action;
                  return (
                    <button
                      key={action}
                      type="button"
                      data-testid={`rebind-${action}`}
                      onClick={() => setCapturingAction(waiting ? null : action)}
                      className={`flex items-center justify-between rounded-xs border px-2 py-1 text-left text-[11px] ${
                        waiting
                          ? 'border-[#d4b468] bg-[#9e8244]/25 text-[#f4ecdc]'
                          : 'border-[#9e8244]/25 text-[#c9bfa8] hover:border-[#9e8244]/60'
                      }`}
                    >
                      <span>{KEYBIND_LABELS[action]}</span>
                      <span className="font-mono text-[10px] text-[#c9aa63]">
                        {waiting ? 'Press key...' : formatKeyLabel(keybinds[action])}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="space-y-2 border-t border-[#9e8244]/20 pt-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <span className="font-serif tracking-[0.18em] text-[#c9aa63] uppercase">
                  Moderation
                </span>
                <p className="text-[11px] text-[#8e8299]">
                  Anonymous session storage only; reports auto-hide at 3 flags.
                </p>
              </div>
              <button
                type="button"
                data-testid="toggle-moderation-queue"
                onClick={() => setReviewOpen((o) => !o)}
                className="rounded-xs border border-[#9e8244]/35 px-2.5 py-1 font-mono text-[11px] text-[#d6c8ad] hover:bg-[#9e8244]/15"
              >
                {reviewOpen ? 'Hide list' : 'Review list'}
              </button>
            </div>

            {reviewOpen && (
              <div
                data-testid="moderation-review-list"
                className="max-h-44 space-y-2 overflow-y-auto rounded-xs border border-[#9e8244]/25 bg-[#07050c] p-2.5 text-xs"
              >
                {queue.length === 0 ? (
                  <p className="text-[#8e8299]">No reported inscriptions in queue.</p>
                ) : (
                  queue.map((item) => (
                    <div
                      key={item.targetId}
                      className="flex flex-col gap-1.5 border-b border-[#9e8244]/15 pb-2 last:border-b-0 last:pb-0"
                    >
                      <div className="flex items-center justify-between font-mono text-[10px] text-[#a79c86]">
                        <span>
                          {item.targetKind} · {item.reportCount} reports ·{' '}
                          {item.isHidden ? 'HIDDEN' : item.reviewStatus}
                        </span>
                        <span>— {item.signatureOrAuthor}</span>
                      </div>
                      <p className="line-clamp-2 font-serif text-[#dcd2be]">{item.excerpt}</p>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            const res = await reviewFlaggedContent({
                              targetKind: item.targetKind,
                              targetId: item.targetId,
                              decision: 'approve',
                            });
                            setReviewMsg(res.ok ? 'Approved / restored locally.' : res.error);
                            setQueue(await fetchFlaggedModerationItems(letters));
                          }}
                          className="rounded-xs border border-[#9e8244]/40 px-2 py-0.5 font-mono text-[10px] uppercase text-[#c9aa63] hover:bg-[#9e8244]/20"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            const res = await reviewFlaggedContent({
                              targetKind: item.targetKind,
                              targetId: item.targetId,
                              decision: 'remove',
                            });
                            hideLetterById(item.targetId);
                            setReviewMsg(res.ok ? 'Hidden from library.' : res.error);
                            setQueue(await fetchFlaggedModerationItems(letters));
                          }}
                          className="rounded-xs border border-[#9e8244]/40 px-2 py-0.5 font-mono text-[10px] uppercase text-[#d87d68] hover:bg-[#d87d68]/15"
                        >
                          Hide
                        </button>
                      </div>
                    </div>
                  ))
                )}
                {reviewMsg && <p className="text-[11px] text-[#c9aa63]">{reviewMsg}</p>}
              </div>
            )}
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

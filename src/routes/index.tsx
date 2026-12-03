import { lazy, Suspense, useEffect } from 'react';
import { ClientOnly, createFileRoute } from '@tanstack/react-router';
import { attachAudioGestureListeners, unlockAudioOnGesture } from '../audio/audioEngine';
import { emitAnalyticsEvent } from '../lib/analytics';
import { LetterReader } from '../components/LetterReader';
import { LetterWriter } from '../components/LetterWriter';
import { BookReader } from '../components/BookReader';
import { CoordinateNavigator } from '../components/CoordinateNavigator';
import { DebugOverlay } from '../components/DebugOverlay';
import { LedgerModal } from '../components/LedgerModal';
import { SettingsModal } from '../components/SettingsModal';
import { SubtitleBar } from '../components/SubtitleBar';
import { useVeyluneStore } from '../store/useVeyluneStore';

const VeyluneCanvas = lazy(() => import('../game/VeyluneCanvas'));

export const Route = createFileRoute('/')({
  ssr: false,
  component: VeylunePage,
});

function enterLibrary() {
  unlockAudioOnGesture();
  useVeyluneStore.getState().setPointerLocked(true);
  const canvas = document.querySelector('canvas');
  if (canvas && typeof canvas.requestPointerLock === 'function') {
    Promise.resolve(canvas.requestPointerLock()).catch(() => {});
  }
}

function VeylunePage() {
  useEffect(() => {
    void useVeyluneStore.getState().hydratePlayerProgress();
    const detach = attachAudioGestureListeners();
    const onUnload = () => {
      const st = useVeyluneStore.getState();
      emitAnalyticsEvent('session_end', {
        lettersReadCount: Object.keys(st.readLetterCounts).length,
        wardsCount: st.wards.length,
        deepestFloorAbs: Math.abs(st.currentFloor),
      });
    };
    window.addEventListener('pagehide', onUnload);
    return () => {
      window.removeEventListener('pagehide', onUnload);
      detach();
    };
  }, []);
  const isPointerLocked = useVeyluneStore((s) => s.isPointerLocked);
  const analyticsEnabled = useVeyluneStore((s) => s.analyticsEnabled);
  const setAnalyticsOptIn = useVeyluneStore((s) => s.setAnalyticsOptIn);
  const hovered = useVeyluneStore((s) => s.hoveredInteractable);
  const readingLetter = useVeyluneStore((s) => s.readingLetter);
  const openBook = useVeyluneStore((s) => s.openBook);
  const placementDraft = useVeyluneStore((s) => s.placementDraft);
  const navigatorOpen = useVeyluneStore((s) => s.navigatorOpen);
  const settingsOpen = useVeyluneStore((s) => s.settingsOpen);
  const setSettingsOpen = useVeyluneStore((s) => s.setSettingsOpen);
  const ledgerOpen = useVeyluneStore((s) => s.ledgerOpen);
  const setLedgerOpen = useVeyluneStore((s) => s.setLedgerOpen);
  const activeHintToast = useVeyluneStore((s) => s.activeHintToast);
  const currentFloor = useVeyluneStore((s) => s.currentFloor);
  const [px, pz] = useVeyluneStore((s) => s.playerCoords);

  const modalOpen = Boolean(
    readingLetter || openBook || placementDraft || navigatorOpen || settingsOpen || ledgerOpen
  );

  return (
    <div
      className="relative h-screen w-screen overflow-hidden bg-[#050408] select-none"
      style={{ width: '100vw', height: '100dvh', minHeight: '100dvh' }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <style>{`
        @keyframes veylunePop {
          0% { opacity: 0; transform: scale(0.86) translateY(10px); letter-spacing: 0.44em; }
          100% { opacity: 1; transform: scale(1) translateY(0); letter-spacing: 0.34em; }
        }
        @keyframes veylunePulse {
          0%, 100% { opacity: 0.45; }
          50% { opacity: 0.92; }
        }
      `}</style>

      {/* Fullscreen 3D canvas (serves as moody live backdrop on the title screen) */}
      <div
        className={`h-full w-full transition-all duration-700 ${
          !isPointerLocked && !modalOpen ? 'scale-[1.03] blur-[2px] brightness-75' : ''
        }`}
        style={{ width: '100%', height: '100dvh' }}
      >
        <ClientOnly fallback={<div className="h-full w-full bg-[#050408]" />}>
          <Suspense fallback={<div className="h-full w-full bg-[#050408]" />}>
            <VeyluneCanvas />
          </Suspense>
        </ClientOnly>
      </div>

      {/* Top-left coordinates bar for easy screenshotting (only while inside the library) */}
      {isPointerLocked && !modalOpen && (
        <div className="pointer-events-none absolute top-4 left-4 z-20 flex items-center gap-3 rounded-xs border border-[#9e8244]/35 bg-[#07050b]/80 px-3.5 py-2 backdrop-blur-xs">
          <span className="font-serif text-[11px] tracking-[0.24em] text-[#b39552] uppercase">
            Veylune
          </span>
          <span className="h-3 w-px bg-[#9e8244]/35" />
          <span className="font-mono text-xs tracking-wider text-[#ebe2cf]">
            X <strong className="font-semibold text-[#c9aa63]">{px}</strong>
            <span className="mx-2 text-[#5c5166]">·</span>
            F <strong className="font-semibold text-[#c9aa63]">{currentFloor}</strong>
            <span className="mx-2 text-[#5c5166]">·</span>
            Z <strong className="font-semibold text-[#c9aa63]">{pz}</strong>
          </span>
        </div>
      )}

      {/* Exact viewport-aligned center reticle + whisper-only object name when aiming */}
      {isPointerLocked && !modalOpen && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
          <div className="relative flex items-center justify-center">
            <div
              className={`rounded-full transition-all ${
                hovered
                  ? 'h-2 w-2 bg-[#d4b468] shadow-[0_0_8px_#d4b468]'
                  : 'h-1.5 w-1.5 bg-[#ebe2cf]/40'
              }`}
            />
            {hovered && (
              <span className="absolute top-5 whitespace-nowrap font-serif text-xs tracking-[0.18em] text-[#e6dac3]/85 uppercase drop-shadow-[0_1px_6px_rgba(0,0,0,0.95)]">
                {hovered.label}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Clean Main Screen: ONLY VEYLUNE popping in center + "Press anywhere to enter" at bottom */}
      {!isPointerLocked && !modalOpen && (
        <div
          onClick={enterLibrary}
          className="absolute inset-0 z-20 flex cursor-pointer flex-col items-center justify-between bg-[radial-gradient(circle_at_center,rgba(14,10,22,0.24)_0%,rgba(5,4,8,0.82)_78%,#040307_100%)] py-14"
        >
          <div className="flex w-full justify-end gap-2 px-6">
            <button
              type="button"
              data-testid="open-navigator-btn"
              onClick={(e) => {
                e.stopPropagation();
                unlockAudioOnGesture();
                useVeyluneStore.getState().setNavigatorOpen(true);
              }}
              className="rounded-xs border border-[#9e8244]/40 bg-[#07050b]/75 px-3 py-1.5 font-serif text-[11px] tracking-[0.2em] text-[#d6c8ad] uppercase transition-colors hover:border-[#d4b468] hover:text-[#f0e7d5]"
            >
              Navigate [G]
            </button>
            <button
              type="button"
              data-testid="open-ledger-btn"
              onClick={(e) => {
                e.stopPropagation();
                unlockAudioOnGesture();
                setLedgerOpen(true);
              }}
              className="rounded-xs border border-[#9e8244]/40 bg-[#07050b]/75 px-3 py-1.5 font-serif text-[11px] tracking-[0.2em] text-[#d6c8ad] uppercase transition-colors hover:border-[#d4b468] hover:text-[#f0e7d5]"
            >
              Ledger [L]
            </button>
            <button
              type="button"
              data-testid="open-settings-btn"
              onClick={(e) => {
                e.stopPropagation();
                unlockAudioOnGesture();
                setSettingsOpen(true);
              }}
              className="rounded-xs border border-[#9e8244]/40 bg-[#07050b]/75 px-3 py-1.5 font-serif text-[11px] tracking-[0.2em] text-[#d6c8ad] uppercase transition-colors hover:border-[#d4b468] hover:text-[#f0e7d5]"
            >
              Settings [O]
            </button>
          </div>

          <h1
            className="pl-[0.34em] font-serif text-6xl font-light text-[#f0e7d5] drop-shadow-[0_6px_30px_rgba(0,0,0,0.92)] sm:text-7xl"
            style={{ animation: 'veylunePop 0.9s cubic-bezier(0.16, 1, 0.3, 1) forwards' }}
          >
            VEYLUNE
          </h1>

          <div className="flex flex-col items-center gap-3 px-6 text-center">
            <p
              className="font-serif text-sm tracking-[0.26em] text-[#d6c8ad] uppercase"
              style={{ animation: 'veylunePulse 2.8s ease-in-out infinite' }}
            >
              Press anywhere to enter
            </p>
            <div
              data-testid="start-content-note"
              onClick={(e) => e.stopPropagation()}
              className="max-w-lg space-y-1 rounded-xs border border-[#9e8244]/25 bg-[#07050b]/70 px-4 py-2 text-[11px] text-[#a79c86]"
            >
              <p>
                Content note: slow dread, darkness, fire imagery, distant cries, and startling
                encounters. Gentle mode and Photosensitivity options are in Settings [O].
              </p>
              <button
                type="button"
                data-testid="start-analytics-toggle"
                onClick={() => setAnalyticsOptIn(!analyticsEnabled)}
                className="cursor-pointer font-mono text-[10px] tracking-wider text-[#c9aa63] uppercase underline-offset-2 hover:underline"
              >
                Optional anonymous session metrics (no personal data):{' '}
                {analyticsEnabled ? 'ON' : 'OFF'}
              </button>
            </div>
          </div>
        </div>
      )}

      <LetterReader />
      <LetterWriter />
      <BookReader />
      <CoordinateNavigator />
      <SettingsModal />
      <LedgerModal />
      <SubtitleBar />
      {isPointerLocked && !modalOpen && activeHintToast && (
        <div
          data-testid="first-fifteen-hint"
          className="pointer-events-none absolute top-16 left-1/2 z-20 -translate-x-1/2 rounded-xs border border-[#9e8244]/35 bg-[#07050b]/80 px-4 py-1.5 font-serif text-xs tracking-[0.14em] text-[#e6dac3]/90 backdrop-blur-xs"
        >
          {activeHintToast.text}
        </div>
      )}
      <DebugOverlay />
    </div>
  );
}
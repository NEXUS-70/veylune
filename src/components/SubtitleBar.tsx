import { useVeyluneStore } from '../store/useVeyluneStore';

/** Subtle whisper & ambient audio subtitle bar shown when enabled in Accessibility settings. */
export function SubtitleBar() {
  const whisperSubtitles = useVeyluneStore((s) => s.whisperSubtitles);
  const activeSubtitle = useVeyluneStore((s) => s.activeSubtitle);
  const isPointerLocked = useVeyluneStore((s) => s.isPointerLocked);
  const readingLetter = useVeyluneStore((s) => s.readingLetter);
  const openBook = useVeyluneStore((s) => s.openBook);
  const placementDraft = useVeyluneStore((s) => s.placementDraft);
  const navigatorOpen = useVeyluneStore((s) => s.navigatorOpen);
  const settingsOpen = useVeyluneStore((s) => s.settingsOpen);
  const ledgerOpen = useVeyluneStore((s) => s.ledgerOpen);

  if (
    !whisperSubtitles ||
    !activeSubtitle ||
    !isPointerLocked ||
    readingLetter ||
    openBook ||
    placementDraft ||
    navigatorOpen ||
    settingsOpen ||
    ledgerOpen
  ) {
    return null;
  }

  return (
    <div
      aria-live="polite"
      data-testid="whisper-subtitles"
      className="pointer-events-none absolute bottom-10 left-1/2 z-20 -translate-x-1/2 rounded-xs border border-[#9e8244]/25 bg-[#07050b]/80 px-4 py-1.5 font-serif text-xs tracking-wide text-[#e6dac3]/90 italic backdrop-blur-xs"
    >
      {activeSubtitle.text}
    </div>
  );
}

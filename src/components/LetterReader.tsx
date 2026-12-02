import { useVeyluneStore } from '../store/useVeyluneStore';

function relockCanvas() {
  const canvas = document.querySelector('canvas');
  if (canvas && typeof canvas.requestPointerLock === 'function') {
    Promise.resolve(canvas.requestPointerLock()).catch(() => {});
  }
}

export function LetterReader() {
  const letter = useVeyluneStore((s) => s.readingLetter);
  const readCount = useVeyluneStore((s) =>
    letter ? (s.readLetterCounts[letter.id] ?? 1) : 0
  );
  const closeLetter = useVeyluneStore((s) => s.closeLetter);

  if (!letter) return null;

  const secondReadMargin = readCount >= 2 ? letter.meta?.secondReadMargin : undefined;

  function handleClose() {
    closeLetter();
    relockCanvas();
  }

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center bg-black/75 p-6 backdrop-blur-xs"
      onClick={handleClose}
    >
      <div
        className="max-h-[82vh] w-full max-w-2xl overflow-y-auto rounded-sm border border-[#9e8244]/45 bg-[#120e18] p-10 text-[#ece3d0] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <p className="whitespace-pre-wrap font-serif text-lg leading-relaxed">{letter.body}</p>

        {secondReadMargin && (
          <p className="mt-5 border-l-2 border-[#9e8244]/50 pl-3 font-serif text-sm italic text-[#d4b468]/90">
            {secondReadMargin}
          </p>
        )}

        <div className="mt-8 flex items-center justify-between border-t border-[#9e8244]/25 pt-4 text-sm text-[#a89d8a]">
          <span className="italic">— {letter.signature || 'Anonymous'}</span>
          <button
            type="button"
            onClick={handleClose}
            className="cursor-pointer rounded border border-[#9e8244]/45 px-4 py-1.5 text-xs tracking-wider text-[#ece3d0] uppercase transition hover:bg-[#9e8244]/20"
          >
            Return
          </button>
        </div>
      </div>
    </div>
  );
}
import { useState } from 'react';
import { useVeyluneStore } from '../store/useVeyluneStore';

function relockCanvas() {
  const canvas = document.querySelector('canvas');
  if (canvas && typeof canvas.requestPointerLock === 'function') {
    Promise.resolve(canvas.requestPointerLock()).catch(() => {});
  }
}

export function CoordinateNavigator() {
  const open = useVeyluneStore((s) => s.navigatorOpen);
  const [px, pz] = useVeyluneStore((s) => s.playerCoords);
  const currentFloor = useVeyluneStore((s) => s.currentFloor);
  const setNavigatorOpen = useVeyluneStore((s) => s.setNavigatorOpen);
  const requestTeleport = useVeyluneStore((s) => s.requestTeleport);

  const [xInput, setXInput] = useState('');
  const [floorInput, setFloorInput] = useState('');
  const [zInput, setZInput] = useState('');
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  function handleClose() {
    setNavigatorOpen(false);
    relockCanvas();
  }

  function handleTravel(e: React.FormEvent) {
    e.preventDefault();
    const tx = Number(xInput.trim());
    const tz = Number(zInput.trim());
    const tFloor = floorInput.trim() === '' ? currentFloor : Number(floorInput.trim());
    if (
      !Number.isFinite(tx) ||
      !Number.isFinite(tz) ||
      !Number.isInteger(tFloor) ||
      xInput.trim() === '' ||
      zInput.trim() === ''
    ) {
      setError('Enter valid numbers for X and Z, and an integer for Floor.');
      return;
    }
    setError(null);
    requestTeleport({ x: tx, floor: tFloor, z: tz, lookAt: [tx, tz] });
    relockCanvas();
  }

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center bg-black/75 p-6 backdrop-blur-xs"
      onClick={handleClose}
    >
      <div
        className="w-full max-w-md rounded-sm border border-[#9e8244]/40 bg-[#120e18] p-7 text-[#ebe2cf] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="font-serif text-xl tracking-wide">Go to Coordinates</h2>
        <p className="mt-1 font-mono text-xs text-[#a68a4d]">
          Current: X {px} · Floor {currentFloor} · Z {pz}
        </p>

        <form onSubmit={handleTravel} className="mt-5">
          <div className="grid grid-cols-3 gap-3">
            <input
              type="text"
              inputMode="numeric"
              value={xInput}
              onChange={(e) => setXInput(e.target.value)}
              placeholder="X"
              aria-label="X coordinate"
              className="rounded border border-[#9e8244]/30 bg-[#09070d] px-3 py-2 font-mono text-sm text-[#f2ead8] outline-none focus:border-[#b89752]"
            />
            <input
              type="text"
              inputMode="numeric"
              value={floorInput}
              onChange={(e) => setFloorInput(e.target.value)}
              placeholder={`Floor (${currentFloor})`}
              aria-label="Floor coordinate"
              className="rounded border border-[#9e8244]/30 bg-[#09070d] px-3 py-2 font-mono text-sm text-[#f2ead8] outline-none focus:border-[#b89752]"
            />
            <input
              type="text"
              inputMode="numeric"
              value={zInput}
              onChange={(e) => setZInput(e.target.value)}
              placeholder="Z"
              aria-label="Z coordinate"
              className="rounded border border-[#9e8244]/30 bg-[#09070d] px-3 py-2 font-mono text-sm text-[#f2ead8] outline-none focus:border-[#b89752]"
            />
          </div>

          {error && <p className="mt-2 text-xs text-[#d4a855]">{error}</p>}

          <div className="mt-5 flex items-center justify-between">
            <button
              type="button"
              onClick={() => {
                requestTeleport({ x: 0, floor: 0, z: 4, lookAt: [0, 0] });
                relockCanvas();
              }}
              className="cursor-pointer text-xs tracking-wider text-[#9c92a6] uppercase hover:text-[#f2ead8]"
            >
              Origin (0, 0, 0)
            </button>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleClose}
                className="cursor-pointer px-3 py-2 text-xs tracking-wider text-[#9c92a6] uppercase hover:text-white"
              >
                Close
              </button>
              <button
                type="submit"
                className="cursor-pointer rounded bg-[#9e8244] px-4 py-2 text-xs font-medium tracking-wider text-[#0c0910] uppercase transition hover:bg-[#b89752]"
              >
                Travel
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
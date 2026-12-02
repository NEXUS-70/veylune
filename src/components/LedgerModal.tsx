import { useEffect } from 'react';
import { LEDGER_THREADS, buildLedgerThreadView, type HintStrength } from '../lib/ledger';
import { getTaskDefinition } from '../lib/tasks';
import { useVeyluneStore } from '../store/useVeyluneStore';

function relockCanvas() {
  const canvas = document.querySelector('canvas');
  if (canvas && typeof canvas.requestPointerLock === 'function') {
    Promise.resolve(canvas.requestPointerLock()).catch(() => {});
  }
}

const HINT_MODES: Array<{ value: HintStrength; label: string }> = [
  { value: 'off', label: 'Off' },
  { value: 'soft', label: 'Soft' },
  { value: 'strong', label: 'Strong' },
];

/** Diegetic leather-bound Ledger of Hours (key L): one page per story thread, soft hints, coordinate bookmark. */
export function LedgerModal() {
  const open = useVeyluneStore((s) => s.ledgerOpen);
  const setLedgerOpen = useVeyluneStore((s) => s.setLedgerOpen);
  const pageIndex = useVeyluneStore((s) => s.ledgerPageIndex);
  const setLedgerPageIndex = useVeyluneStore((s) => s.setLedgerPageIndex);
  const hintStrength = useVeyluneStore((s) => s.hintStrength);
  const setHintStrength = useVeyluneStore((s) => s.setHintStrength);
  const readAnchorIds = useVeyluneStore((s) => s.readAnchorIds);
  const ledgerLines = useVeyluneStore((s) => s.ledgerLines);
  const taskState = useVeyluneStore((s) => s.taskState);
  const wards = useVeyluneStore((s) => s.wards);
  const [px, pz] = useVeyluneStore((s) => s.playerCoords);
  const [cx, cz] = useVeyluneStore((s) => s.currentChunk);
  const currentFloor = useVeyluneStore((s) => s.currentFloor);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'KeyL' || e.code === 'Escape') {
        e.preventDefault();
        setLedgerOpen(false);
        relockCanvas();
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        setLedgerPageIndex((pageIndex + 1) % LEDGER_THREADS.length);
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        setLedgerPageIndex((pageIndex + LEDGER_THREADS.length - 1) % LEDGER_THREADS.length);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, pageIndex, setLedgerOpen, setLedgerPageIndex]);

  if (!open) return null;

  const safeIndex = Math.max(0, Math.min(LEDGER_THREADS.length - 1, pageIndex));
  const spec = LEDGER_THREADS[safeIndex];
  const view = buildLedgerThreadView(
    spec,
    readAnchorIds,
    ledgerLines[spec.thread],
    hintStrength
  );
  const activeThreadTasks = Object.values(taskState.active)
    .map((t) => ({ state: t, def: getTaskDefinition(t.id) }))
    .filter((entry) => entry.def && entry.def.thread === spec.thread);
  const threadWard = wards.find((w) => w.thread === spec.thread);

  const handleClose = () => {
    setLedgerOpen(false);
    relockCanvas();
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#040308]/80 p-4 backdrop-blur-xs"
      data-testid="ledger-modal"
      onClick={handleClose}
    >
      {/* Leather cover */}
      <div
        className="relative flex w-full max-w-4xl flex-col rounded-sm border-2 border-[#593c23] bg-[#1c120d] p-3 shadow-[0_28px_90px_rgba(0,0,0,0.95)] sm:p-4"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Thread ribbon tabs */}
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 px-1">
          <div className="flex flex-wrap gap-1.5">
            {LEDGER_THREADS.map((t, idx) => {
              const active = idx === safeIndex;
              return (
                <button
                  key={t.thread}
                  type="button"
                  data-testid={`ledger-tab-${t.thread}`}
                  onClick={() => setLedgerPageIndex(idx)}
                  className={`rounded-xs border px-2.5 py-1 font-serif text-[11px] tracking-wider uppercase transition ${
                    active
                      ? 'border-[#d4b468] bg-[#4a2e1a] text-[#f4ecdc]'
                      : 'border-[#5c4028] bg-[#140d09] text-[#a9987e] hover:border-[#9e8244]/70 hover:text-[#e6dac3]'
                  }`}
                >
                  {t.title}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            data-testid="ledger-close-btn"
            onClick={handleClose}
            className="rounded-xs border border-[#9e8244]/50 bg-[#120b08] px-3 py-1 font-mono text-[11px] text-[#d4b468] hover:bg-[#9e8244]/20"
          >
            Close [L]
          </button>
        </div>

        {/* Two-page parchment spread */}
        <div className="grid min-h-[420px] grid-cols-1 overflow-hidden rounded-xs border border-[#7b623f] bg-[#e9dcc0] text-[#281c14] shadow-inner md:grid-cols-2">
          {/* Left page: Thread heading, recorded anchors, seal */}
          <div className="flex flex-col justify-between border-b border-[#b9a379] p-6 md:border-r md:border-b-0">
            <div>
              <div className="flex items-start justify-between border-b border-[#9e8244]/40 pb-3">
                <div>
                  <p className="font-serif text-[10px] tracking-[0.24em] text-[#6d5230] uppercase">
                    Ledger of Hours · Page {safeIndex + 1} of {LEDGER_THREADS.length}
                  </p>
                  <h2
                    className="mt-0.5 text-2xl font-normal text-[#23170f]"
                    style={{ fontFamily: spec.handFont }}
                  >
                    {spec.title}
                  </h2>
                  <p className="text-xs italic text-[#5e4832]">{spec.subtitle}</p>
                </div>
                <span
                  title="Thread Seal Slot"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#7c5c32]/50 bg-[#d8c49e] font-serif text-xs text-[#694823]"
                >
                  {view.discoveredAnchors.length}/{view.totalAnchors}
                </span>
              </div>

              <div className="mt-4 space-y-2.5 text-sm" style={{ fontFamily: spec.handFont }}>
                {view.discoveredAnchors.length === 0 ? (
                  <p className="italic text-[#6a5640]">
                    No anchored pages from this thread have been entered yet.
                  </p>
                ) : (
                  view.discoveredAnchors.map((a) => (
                    <div
                      key={a.id}
                      className="rounded-xs border border-[#9e8244]/30 bg-[#f2e7cf]/70 px-3 py-2"
                    >
                      <div className="flex items-center justify-between text-[11px] font-sans uppercase tracking-wider text-[#6e5536]">
                        <span>{a.voice}</span>
                        <span>
                          ({a.coords.cx}, {a.coords.floor}, {a.coords.cz})
                        </span>
                      </div>
                      <p className="mt-1 line-clamp-2 text-[13px] leading-snug text-[#2b1e16]">
                        {a.text}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="mt-4 space-y-1.5 border-t border-[#9e8244]/30 pt-2.5 font-mono text-[11px] text-[#5e4832]">
              {threadWard && (
                <div
                  data-testid={`ledger-ward-${threadWard.id}`}
                  className="flex items-center justify-between rounded-xs border border-[#8e7041]/40 bg-[#dfd0ae]/70 px-2.5 py-1 text-[10px]"
                >
                  <span>
                    {threadWard.name} (T{threadWard.tier} · {threadWard.charges} chg
                    {threadWard.cracked ? ' · cracked' : ''})
                  </span>
                  <span>
                    {threadWard.dormant
                      ? `dormant (relight ${threadWard.refreshSconcesNeeded})`
                      : `${Math.ceil(threadWard.warmthSec)}s`}
                  </span>
                </div>
              )}
              <div>
                Bookmark: X {px} · Floor {currentFloor} · Z {pz} · Room C({cx}, {currentFloor}, {cz}) · Pages {taskState.pages}
              </div>
            </div>
          </div>

          {/* Right page: Handwritten ledger lines + soft/strong hints */}
          <div
            className="flex flex-col justify-between p-6"
            style={{
              backgroundImage:
                'repeating-linear-gradient(to bottom, transparent 0px, transparent 27px, rgba(110, 86, 52, 0.14) 28px)',
            }}
          >
            <div>
              <h3 className="border-b border-[#9e8244]/40 pb-2 font-serif text-xs tracking-[0.2em] text-[#6d5230] uppercase">
                Entries & Tasks
              </h3>
              <div
                className="mt-3 space-y-2 text-[14px] leading-relaxed"
                style={{ fontFamily: spec.handFont }}
              >
                {activeThreadTasks.map(({ state: tState, def }) =>
                  def ? (
                    <div
                      key={def.id}
                      data-testid={`ledger-task-${def.id}`}
                      className="rounded-xs border border-[#8e7041]/45 bg-[#f2e7cf]/75 px-3 py-2 text-xs font-sans text-[#2d2015]"
                    >
                      <div className="flex items-center justify-between font-semibold">
                        <span>{def.title}</span>
                        <span className="font-mono text-[11px] text-[#6d5230]">
                          {tState.progress}/{tState.target}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-[#5c4529]">{def.description}</p>
                      {tState.carriedItem && (
                        <span className="mt-1 inline-block font-mono text-[10px] text-[#7c4d21]">
                          Carrying: {tState.carriedItem}
                        </span>
                      )}
                    </div>
                  ) : null
                )}
                {view.lines.length === 0 && activeThreadTasks.length === 0 ? (
                  <p className="italic text-[#6a5640]">
                    The page waits for completed deeds, delivered letters, or relit sconces.
                  </p>
                ) : (
                  view.lines.map((line, i) => (
                    <p key={i} className="border-l-2 border-[#7b582d]/45 pl-2.5">
                      {line}
                    </p>
                  ))
                )}
              </div>

              {view.hintText && (
                <div
                  data-testid="ledger-hint-box"
                  className="mt-5 rounded-xs border border-[#8e7041]/45 bg-[#dfd0ae]/80 p-3 text-xs text-[#3b2a1c]"
                >
                  <span className="block font-serif text-[10px] tracking-[0.18em] text-[#6d5230] uppercase">
                    Margin Hint ({hintStrength})
                  </span>
                  <p className="mt-1 italic leading-relaxed">{view.hintText}</p>
                </div>
              )}
            </div>

            <div className="mt-4 flex items-center justify-between border-t border-[#9e8244]/30 pt-3 text-xs">
              <span className="font-serif text-[11px] tracking-wider text-[#6d5230] uppercase">
                Hint Strength
              </span>
              <div className="flex gap-1">
                {HINT_MODES.map((m) => (
                  <button
                    key={m.value}
                    type="button"
                    data-testid={`ledger-hint-${m.value}`}
                    onClick={() => setHintStrength(m.value)}
                    className={`rounded-xs border px-2 py-0.5 font-mono text-[11px] uppercase ${
                      hintStrength === m.value
                        ? 'border-[#6d4c23] bg-[#6d4c23] text-[#f5ebd6]'
                        : 'border-[#9e8244]/45 bg-[#efe3c8] text-[#5c4529] hover:bg-[#e2d1ac]'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

import { useEffect, useState } from 'react';
import {
  computeReplyPlacement,
  isReplyToLetter,
  isTimeCapsuleExpired,
  makeGiftCandleObjectId,
  parseReplyEnvelope,
} from '../lib/communitySync';
import { resolveLetterLook } from '../lib/letterStyle';
import { reportLibraryContent } from '../lib/supabase';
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
  const reduceHeadBob = useVeyluneStore((s) => s.reduceHeadBob);
  const closeLetter = useVeyluneStore((s) => s.closeLetter);
  const hideLetterById = useVeyluneStore((s) => s.hideLetterById);
  const startWriting = useVeyluneStore((s) => s.startWriting);
  const allLetters = useVeyluneStore((s) => s.letters);
  const giftCandles = useVeyluneStore((s) => s.giftCandles);
  const wards = useVeyluneStore((s) => s.wards);
  const leaveGiftCandle = useVeyluneStore((s) => s.leaveGiftCandle);
  const claimGiftCandle = useVeyluneStore((s) => s.claimGiftCandle);

  const [reporting, setReporting] = useState(false);
  const [reportReason, setReportReason] = useState('Abusive / harassment');
  const [reportNote, setReportNote] = useState<string | null>(null);
  const [submittingReport, setSubmittingReport] = useState(false);
  const [giftNote, setGiftNote] = useState<string | null>(null);

  useEffect(() => {
    setReporting(false);
    setReportNote(null);
    setSubmittingReport(false);
    setGiftNote(null);
  }, [letter?.id]);

  if (!letter) return null;

  const isReportable = !letter.meta?.isAnchor && !letter.id.startsWith('lore_');
  const envelope = parseReplyEnvelope(letter.body);
  const nearbyReplies = allLetters.filter(
    (other) =>
      other.id !== letter.id &&
      !isTimeCapsuleExpired(other.expires_at) &&
      isReplyToLetter(other, letter.id)
  );
  const expectedGiftId = makeGiftCandleObjectId(
    letter.chunk_x,
    letter.chunk_y ?? 0,
    letter.chunk_z,
    letter.id
  );
  const activeGift = giftCandles.find(
    (g) => g.active && (g.id === expectedGiftId || (g.cx === letter.chunk_x && g.floor === (letter.chunk_y ?? 0) && g.cz === letter.chunk_z))
  );

  const look = resolveLetterLook(letter);
  const secondReadMargin = readCount >= 2 ? letter.meta?.secondReadMargin : undefined;
  const paragraphs = envelope.cleanBody.split('\n');
  const shakePx = !reduceHeadBob && look.shakeIntensity > 0.22 ? look.shakeIntensity * 0.9 : 0;

  function handleClose() {
    closeLetter();
    relockCanvas();
  }

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center bg-black/75 p-6 backdrop-blur-xs"
      onClick={handleClose}
    >
      {shakePx > 0 && (
        <style>{`
          @keyframes veyluneInkTremor {
            0%, 100% { transform: translate(0px, 0px); }
            25% { transform: translate(${shakePx.toFixed(2)}px, -${(shakePx * 0.5).toFixed(2)}px); }
            50% { transform: translate(-${(shakePx * 0.7).toFixed(2)}px, ${shakePx.toFixed(2)}px); }
            75% { transform: translate(${(shakePx * 0.4).toFixed(2)}px, ${(shakePx * 0.6).toFixed(2)}px); }
          }
        `}</style>
      )}
      <div
        data-testid="letter-reader-sheet"
        data-paper={look.paper.id}
        data-ink={look.inkName}
        data-font={look.fontName}
        className={`relative max-h-[82vh] w-full ${look.paper.maxWidthClass} overflow-y-auto rounded-xs border p-8 sm:p-10`}
        style={{
          backgroundColor: look.paper.bg,
          backgroundImage: look.paper.patternCss,
          borderColor: look.paper.borderColor,
          boxShadow: look.paper.boxShadow,
          clipPath: look.paper.clipPath,
          color: look.inkColor,
          fontFamily: look.fontFamily,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between text-[11px] tracking-[0.18em] uppercase opacity-65">
          <span>
            {look.paper.label}
            {envelope.isReply ? ` · Reply to ${envelope.replyToName}` : ''}
            {letter.expires_at
              ? ` · Capsule (${new Date(letter.expires_at).toLocaleDateString()})`
              : ''}
          </span>
          <span
            aria-hidden="true"
            className="inline-block h-4 w-4 rounded-full border border-black/25 shadow-inner"
            style={{ backgroundColor: look.sealColor }}
          />
        </div>

        <div
          className="space-y-3 text-lg leading-relaxed"
          style={
            shakePx > 0
              ? { animation: 'veyluneInkTremor 0.24s steps(2, end) infinite' }
              : undefined
          }
        >
          {paragraphs.map((para, idx) => {
            const tilt = look.lineTilts[idx % look.lineTilts.length] ?? 0;
            return (
              <p
                key={idx}
                className="whitespace-pre-wrap"
                style={tilt !== 0 ? { transform: `rotate(${tilt}deg)` } : undefined}
              >
                {para}
              </p>
            );
          })}
        </div>

        {secondReadMargin && (
          <p
            className="mt-5 border-l-2 pl-3 text-sm italic opacity-80"
            style={{ borderColor: look.paper.borderColor }}
          >
            {secondReadMargin}
          </p>
        )}

        {nearbyReplies.length > 0 && (
          <div
            data-testid="letter-replies-list"
            className="mt-5 space-y-2 border-l-2 pl-3 text-sm"
            style={{ borderColor: `${look.paper.borderColor}88` }}
          >
            <p className="font-sans text-[10px] tracking-widest uppercase opacity-65">
              Replies left nearby ({nearbyReplies.length})
            </p>
            {nearbyReplies.map((rep) => {
              const parsed = parseReplyEnvelope(rep.body);
              return (
                <div key={rep.id} className="text-sm opacity-90">
                  <p className="whitespace-pre-wrap">{parsed.cleanBody}</p>
                  <span className="text-xs italic opacity-75">
                    — {rep.signature || 'Anonymous'}
                  </span>
                </div>
              );
            })}
          </div>
        )}

        <div
          className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t pt-4 text-sm"
          style={{ borderColor: `${look.paper.borderColor}66` }}
        >
          <span className="italic opacity-85">— {letter.signature || 'Anonymous'}</span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="letter-reply-btn"
              onClick={() => {
                const place = computeReplyPlacement(letter);
                closeLetter();
                startWriting({
                  mode: 'reply',
                  parentLetterId: letter.id,
                  parentSignature: letter.signature,
                  position: place.position,
                  rotation: place.rotation,
                  placementType: place.placementType,
                });
              }}
              className="cursor-pointer rounded-xs border px-3 py-1.5 font-sans text-xs tracking-wider uppercase opacity-85 transition hover:bg-black/10 hover:opacity-100"
              style={{ borderColor: `${look.paper.borderColor}99`, color: look.inkColor }}
            >
              Reply
            </button>
            {activeGift ? (
              <button
                type="button"
                data-testid="letter-gift-claim"
                onClick={() => {
                  const res = claimGiftCandle(activeGift.id);
                  setGiftNote(
                    res.ok
                      ? `Gift candle warmed ${wards[0]?.name || 'your ward'} (+90s).`
                      : res.reason || 'A gift candle only warms an existing ward.'
                  );
                }}
                className="cursor-pointer rounded-xs border px-3 py-1.5 font-sans text-xs tracking-wider uppercase transition hover:bg-black/10"
                style={{ borderColor: look.paper.borderColor, color: look.inkColor }}
              >
                Accept gift candle
              </button>
            ) : (
              <button
                type="button"
                data-testid="letter-gift-leave"
                onClick={() => {
                  leaveGiftCandle(letter.chunk_x, letter.chunk_y ?? 0, letter.chunk_z, letter.id);
                  setGiftNote('Left a gift candle for whoever finds a ward here.');
                }}
                className="cursor-pointer rounded-xs border px-3 py-1.5 font-sans text-xs tracking-wider uppercase opacity-80 transition hover:bg-black/10 hover:opacity-100"
                style={{ borderColor: `${look.paper.borderColor}88`, color: look.inkColor }}
              >
                Leave gift candle
              </button>
            )}
            {isReportable && (
              <button
                type="button"
                data-testid="letter-report-toggle"
                onClick={() => setReporting((r) => !r)}
                className="cursor-pointer rounded-xs border px-3 py-1.5 font-sans text-xs tracking-wider uppercase opacity-75 transition hover:opacity-100"
                style={{ borderColor: `${look.paper.borderColor}88`, color: look.inkColor }}
              >
                Report
              </button>
            )}
            <button
              type="button"
              onClick={handleClose}
              className="cursor-pointer rounded-xs border px-4 py-1.5 font-sans text-xs tracking-wider uppercase transition hover:bg-black/10"
              style={{ borderColor: look.paper.borderColor, color: look.inkColor }}
            >
              Return
            </button>
          </div>
        </div>

        {isReportable && reporting && (
          <div
            className="mt-4 rounded-xs border p-3 font-sans text-xs"
            style={{ borderColor: `${look.paper.borderColor}66` }}
          >
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                aria-label="Report reason"
                className="rounded-xs border bg-black/10 px-2 py-1 text-xs"
                style={{ borderColor: `${look.paper.borderColor}88`, color: look.inkColor }}
              >
                <option value="Abusive / harassment">Abusive / harassment</option>
                <option value="External link / spam">External link / spam</option>
                <option value="Harmful or inappropriate content">Harmful content</option>
              </select>
              <button
                type="button"
                data-testid="letter-report-submit"
                disabled={submittingReport}
                onClick={async () => {
                  if (submittingReport) return;
                  setSubmittingReport(true);
                  const res = await reportLibraryContent({
                    targetKind: 'letter',
                    targetId: letter.id,
                    reason: reportReason,
                  });
                  setSubmittingReport(false);
                  if (res.autoHidden) {
                    hideLetterById(letter.id);
                    relockCanvas();
                    return;
                  }
                  setReportNote(
                    res.ok
                      ? `Reported (${res.reportCount}/3 until auto-hide).`
                      : res.error || 'Could not record report.'
                  );
                }}
                className="cursor-pointer rounded-xs border px-3 py-1 uppercase tracking-wider hover:bg-black/10 disabled:opacity-40"
                style={{ borderColor: look.paper.borderColor, color: look.inkColor }}
              >
                {submittingReport ? 'Sending...' : 'Submit report'}
              </button>
            </div>
            {reportNote && <p className="mt-2 opacity-80">{reportNote}</p>}
          </div>
        )}
        {giftNote && (
          <p data-testid="letter-gift-note" className="mt-3 font-sans text-xs opacity-80">
            {giftNote}
          </p>
        )}
      </div>
    </div>
  );
}

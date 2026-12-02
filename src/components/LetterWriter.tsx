import { useEffect, useState } from 'react';
import {
  LETTER_BODY_MAX_LEN,
  LETTER_SIGNATURE_MAX_LEN,
  checkAndRecordSubmissionRate,
  validateLetterSubmission,
} from '../lib/moderation';
import { isSupabaseConfigured, saveLetter, type Letter } from '../lib/supabase';
import { getChunkCoords, pickRandomDriftingPlacement } from '../lib/world';
import { useVeyluneStore } from '../store/useVeyluneStore';

function relockCanvas() {
  const canvas = document.querySelector('canvas');
  if (canvas && typeof canvas.requestPointerLock === 'function') {
    Promise.resolve(canvas.requestPointerLock()).catch(() => {});
  }
}

export function LetterWriter() {
  const draft = useVeyluneStore((s) => s.placementDraft);
  const [cx, cz] = useVeyluneStore((s) => s.currentChunk);
  const cancelWriting = useVeyluneStore((s) => s.cancelWriting);
  const addLetter = useVeyluneStore((s) => s.addLetter);
  const notifyLetterWritten = useVeyluneStore((s) => s.notifyLetterWritten);

  const [body, setBody] = useState('');
  const [signature, setSignature] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Guaranteed fresh blank letter every single time
  useEffect(() => {
    setBody('');
    setSignature('');
    setError(null);
    setSaving(false);
  }, [draft]);

  if (!draft) return null;

  const isDrifting = draft.mode === 'drifting';

  function handleCancel() {
    setBody('');
    setSignature('');
    setError(null);
    cancelWriting();
    relockCanvas();
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!draft || !body.trim() || saving) return;

    setSaving(true);
    setError(null);

    const target = isDrifting
      ? pickRandomDriftingPlacement(cx, cz)
      : {
          position: draft.position!,
          rotation: draft.rotation!,
          placementType: draft.placementType!,
        };

    if (!isSupabaseConfigured) {
      const modCheck = validateLetterSubmission({ body, signature });
      if (!modCheck.ok) {
        setSaving(false);
        setError(modCheck.reason || 'Blocked by moderation.');
        return;
      }
      const rateCheck = checkAndRecordSubmissionRate({ accountId: null });
      if (!rateCheck.ok) {
        setSaving(false);
        setError(rateCheck.reason || 'Rate limit reached.');
        return;
      }

      const [px, py, pz] = target.position;
      const coords = getChunkCoords(px, py, pz);
      const localLetter: Letter = {
        id: `local_${Date.now()}`,
        chunk_x: coords.cx,
        chunk_y: coords.cy,
        chunk_z: coords.cz,
        pos_x: px,
        pos_y: py,
        pos_z: pz,
        rot_x: target.rotation[0],
        rot_y: target.rotation[1],
        rot_z: target.rotation[2],
        placement_type: target.placementType,
        body: body.trim(),
        signature: signature.trim() || null,
        created_at: new Date().toISOString(),
        expires_at: null,
      };
      setSaving(false);
      if (!isDrifting) addLetter(localLetter);
      notifyLetterWritten(body, coords.cx, coords.cz);
      setBody('');
      setSignature('');
      setError(null);
      cancelWriting();
      relockCanvas();
      return;
    }

    const result = await saveLetter({
      position: target.position,
      rotation: target.rotation,
      placementType: target.placementType,
      body,
      signature,
    });

    setSaving(false);

    if (result.error || !result.letter) {
      setError(result.error || 'Could not save letter.');
      return;
    }

    if (!isDrifting) {
      addLetter(result.letter);
    }
    notifyLetterWritten(body, result.letter.chunk_x, result.letter.chunk_z);

    setBody('');
    setSignature('');
    setError(null);
    cancelWriting();
    relockCanvas();
  }

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/75 p-6 backdrop-blur-xs">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-2xl rounded-sm border border-[#9e8244]/45 bg-[#120e18] p-8 text-[#ebe2cf] shadow-2xl"
      >
        <div className="mb-4 flex items-baseline justify-between gap-4">
          <h2 className="font-serif text-xl text-[#f2ead8]">
            {isDrifting ? 'Send a drifting letter' : 'Leave a letter'}
          </h2>
          <span className="text-[11px] tracking-widest text-[#a68a4d] uppercase">
            {isDrifting
              ? 'Drifts to an unknown place in Veylune'
              : draft.placementType === 'surface'
                ? 'On surface'
                : 'Floating'}
          </span>
        </div>

        <textarea
          autoFocus
          rows={10}
          maxLength={LETTER_BODY_MAX_LEN}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder={
            isDrifting
              ? 'Write from the desk... once released, this letter vanishes to a random corner of the library.'
              : 'Write something for whoever wanders here next...'
          }
          className="w-full resize-y rounded border border-[#9e8244]/25 bg-[#09070d] p-4 font-serif text-base leading-relaxed text-[#ece3d0] placeholder-[#786d80] outline-none focus:border-[#b89752]"
        />

        <div className="mt-1.5 flex items-center justify-between text-[11px] text-[#8e8299]">
          <span>Anonymous archive · No links or abusive words</span>
          <span className="font-mono">
            {body.trim().length} / {LETTER_BODY_MAX_LEN}
          </span>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
          <input
            type="text"
            maxLength={LETTER_SIGNATURE_MAX_LEN}
            value={signature}
            onChange={(e) => setSignature(e.target.value)}
            placeholder="Sign your name (optional)"
            className="w-60 border-b border-[#9e8244]/35 bg-transparent py-1 font-serif text-sm text-[#ece3d0] placeholder-[#786d80] outline-none focus:border-[#b89752]"
          />

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleCancel}
              className="cursor-pointer px-4 py-2 text-xs tracking-wider text-[#9c92a6] uppercase hover:text-[#f2ead8]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!body.trim() || saving}
              className="cursor-pointer rounded bg-[#9e8244] px-5 py-2 text-xs font-medium tracking-wider text-[#0c0910] uppercase transition hover:bg-[#b89752] disabled:opacity-40"
            >
              {saving ? 'Sending...' : isDrifting ? 'Release letter' : 'Leave letter'}
            </button>
          </div>
        </div>

        {error && <p className="mt-3 text-sm text-[#d4a855]">{error}</p>}
      </form>
    </div>
  );
}
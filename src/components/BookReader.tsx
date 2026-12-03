import { useEffect, useState } from 'react';
import {
  appendBookVersion,
  getBookVersions,
  isImmutableStoryObject,
  loadBookHistoryMap,
  mergeBookVersions,
  revertBookToVersion,
  saveBookHistoryMap,
  type BookVersionSnapshot,
} from '../lib/bookHistory';
import {
  BOOK_AUTHOR_MAX_LEN,
  BOOK_CONTENT_MAX_LEN,
  BOOK_TITLE_MAX_LEN,
  checkAndRecordSubmissionRate,
  validateBookSubmission,
} from '../lib/moderation';
import {
  fetchBookVersions,
  isSupabaseConfigured,
  saveBookEdit,
  type BookRecord,
} from '../lib/supabase';
import { useVeyluneStore } from '../store/useVeyluneStore';

function relockCanvas() {
  const canvas = document.querySelector('canvas');
  if (canvas && typeof canvas.requestPointerLock === 'function') {
    Promise.resolve(canvas.requestPointerLock()).catch(() => {});
  }
}

export function BookReader() {
  const book = useVeyluneStore((s) => s.openBook);
  const currentFloor = useVeyluneStore((s) => s.currentFloor);
  const closeBook = useVeyluneStore((s) => s.closeBook);
  const upsertLocalBook = useVeyluneStore((s) => s.upsertLocalBook);
  const triggerInkThingFromBook = useVeyluneStore((s) => s.triggerInkThingFromBook);

  const [editing, setEditing] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [versions, setVersions] = useState<BookVersionSnapshot[]>([]);
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [content, setContent] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!book) return;
    let active = true;
    const localVersions = getBookVersions(loadBookHistoryMap(), book.bookKey);
    setEditing(false);
    setHistoryOpen(false);
    setVersions(localVersions);
    setTitle(book.title);
    setAuthor(book.isEdited ? book.author : '');
    setContent(book.content);
    setError(null);
    setSaving(false);

    if (isSupabaseConfigured && !isImmutableStoryObject(book.bookKey)) {
      void fetchBookVersions(book.bookKey).then((remote) => {
        if (!active || remote.length === 0) return;
        const merged = mergeBookVersions(localVersions, remote);
        const map = { ...loadBookHistoryMap(), [book.bookKey]: merged };
        saveBookHistoryMap(map);
        setVersions(merged);
      });
    }
    return () => {
      active = false;
    };
  }, [book]);

  if (!book) return null;

  const isImmutable = isImmutableStoryObject(book.bookKey);

  function handleClose() {
    setEditing(false);
    setHistoryOpen(false);
    setError(null);
    closeBook();
    relockCanvas();
  }

  async function persistVersionedBook(params: {
    nextTitle: string;
    nextAuthor: string | null;
    nextContent: string;
    nextHistoryMap: ReturnType<typeof loadBookHistoryMap>;
    nextVersions: BookVersionSnapshot[];
    restoreFromVersion?: number | null;
    baseline?: { title: string; author?: string | null; content: string };
  }) {
    if (!book) return;
    if (!isSupabaseConfigured) {
      const localRecord: BookRecord = {
        book_key: book.bookKey,
        chunk_x: book.cx,
        chunk_y: currentFloor,
        chunk_z: book.cz,
        shelf_id: book.shelfId,
        side: book.side,
        row_idx: book.row,
        col_idx: book.col,
        title: params.nextTitle.trim(),
        author: params.nextAuthor?.trim() || null,
        content: params.nextContent.trim(),
        updated_at: new Date().toISOString(),
      };
      saveBookHistoryMap(params.nextHistoryMap);
      setVersions(params.nextVersions);
      upsertLocalBook(localRecord);
      return { ok: true as const, record: localRecord };
    }

    const res = await saveBookEdit(
      {
        book_key: book.bookKey,
        chunk_x: book.cx,
        chunk_y: currentFloor,
        chunk_z: book.cz,
        shelf_id: book.shelfId,
        side: book.side,
        row_idx: book.row,
        col_idx: book.col,
        title: params.nextTitle,
        author: params.nextAuthor,
        content: params.nextContent,
      },
      {
        restoreFromVersion: params.restoreFromVersion ?? null,
        baseline: params.baseline,
      }
    );

    if (res.error || !res.book) {
      return { ok: false as const, error: res.error || 'Could not save book edit.' };
    }
    const remoteVersions = await fetchBookVersions(book.bookKey);
    const syncedVersions = mergeBookVersions(params.nextVersions, remoteVersions);
    const syncedMap = { ...params.nextHistoryMap, [book.bookKey]: syncedVersions };
    saveBookHistoryMap(syncedMap);
    setVersions(syncedVersions);
    upsertLocalBook(res.book);
    return { ok: true as const, record: res.book };
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!book || !title.trim() || !content.trim() || saving) return;

    if (isImmutable) {
      setError('This bound story volume is immutable.');
      return;
    }

    const modCheck = validateBookSubmission({ title, author, content });
    if (!modCheck.ok) {
      setError(modCheck.reason || 'Blocked by moderation.');
      return;
    }
    if (!isSupabaseConfigured) {
      const rateCheck = checkAndRecordSubmissionRate({ accountId: null });
      if (!rateCheck.ok) {
        setError(rateCheck.reason || 'Rate limit reached.');
        return;
      }
    }

    const baseline =
      versions.length === 0
        ? { title: book.title, author: book.author, content: book.content }
        : undefined;
    const appended = appendBookVersion(
      loadBookHistoryMap(),
      book.bookKey,
      { title, author: author.trim() || null, content },
      baseline
    );
    if (!appended.ok) {
      setError(appended.error || 'Could not update version history.');
      return;
    }

    setSaving(true);
    setError(null);
    const saved = await persistVersionedBook({
      nextTitle: title,
      nextAuthor: author.trim() || null,
      nextContent: content,
      nextHistoryMap: appended.nextMap,
      nextVersions: appended.versions,
      baseline,
    });
    setSaving(false);

    if (!saved?.ok) {
      setError(saved?.error || 'Could not save book edit.');
      return;
    }

    triggerInkThingFromBook(book.bookKey, true, 'written');
    closeBook();
    relockCanvas();
  }

  async function handleRevert(targetVersion: number) {
    if (!book || saving || isImmutable) return;
    const reverted = revertBookToVersion(loadBookHistoryMap(), book.bookKey, targetVersion);
    if (!reverted.ok || !reverted.restored) {
      setError(reverted.error || 'Could not revert book version.');
      return;
    }

    setSaving(true);
    setError(null);
    const saved = await persistVersionedBook({
      nextTitle: reverted.restored.title,
      nextAuthor: reverted.restored.author,
      nextContent: reverted.restored.content,
      nextHistoryMap: reverted.nextMap,
      nextVersions: reverted.versions,
      restoreFromVersion: targetVersion,
    });
    setSaving(false);

    if (!saved?.ok) {
      setError(saved?.error || 'Could not save reverted version.');
      return;
    }
    setTitle(reverted.restored.title);
    setAuthor(reverted.restored.author);
    setContent(reverted.restored.content);
    setHistoryOpen(false);
  }

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center bg-black/75 p-6 backdrop-blur-xs"
      onClick={handleClose}
    >
      <div
        className="max-h-[84vh] w-full max-w-2xl overflow-y-auto rounded-sm border border-[#9e8244]/45 bg-[#120e18] p-9 text-[#ece3d0] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {!editing ? (
          <>
            <div className="flex items-center justify-between gap-4">
              <span className="text-[11px] tracking-[0.22em] text-[#a68a4d] uppercase">
                {book.author}
              </span>
              {book.isEdited && (
                <span className="text-[10px] tracking-[0.2em] text-[#9c92a6] uppercase">
                  Inscribed by a visitor
                </span>
              )}
            </div>

            <h2 className="mt-2 font-serif text-2xl text-[#f2ead8]">{book.title}</h2>
            <div className="my-5 h-px bg-[#9e8244]/25" />
            <p className="whitespace-pre-wrap font-serif text-base leading-relaxed text-[#dfd5bf]">
              {book.content}
            </p>

            <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-[#9e8244]/20 pt-5">
              <div className="flex flex-wrap items-center gap-2">
                {!isImmutable ? (
                  <button
                    type="button"
                    data-testid="book-edit-btn"
                    onClick={() => setEditing(true)}
                    className="cursor-pointer rounded border border-[#9e8244]/45 px-4 py-1.5 text-xs tracking-widest text-[#c9aa63] uppercase transition hover:bg-[#9e8244]/20"
                  >
                    Edit book
                  </button>
                ) : (
                  <span
                    data-testid="book-immutable-badge"
                    className="rounded border border-[#9e8244]/25 px-3 py-1.5 text-[11px] tracking-widest text-[#9c92a6] uppercase"
                  >
                    Protected volume · immutable
                  </span>
                )}
                {versions.length > 0 && (
                  <button
                    type="button"
                    data-testid="book-history-toggle"
                    onClick={() => setHistoryOpen((o) => !o)}
                    className="cursor-pointer rounded border border-[#9e8244]/35 px-3 py-1.5 text-xs tracking-widest text-[#d6c8ad] uppercase transition hover:bg-[#9e8244]/15"
                  >
                    History ({versions.length})
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={handleClose}
                className="cursor-pointer rounded border border-[#9e8244]/35 px-4 py-1.5 text-xs tracking-widest text-[#ece3d0] uppercase transition hover:bg-[#9e8244]/20"
              >
                Return to shelf
              </button>
            </div>

            {historyOpen && versions.length > 0 && (
              <div
                data-testid="book-history-panel"
                className="mt-4 max-h-52 space-y-2 overflow-y-auto rounded border border-[#9e8244]/25 bg-[#09070d] p-3 text-xs"
              >
                {[...versions].reverse().map((v) => (
                  <div
                    key={v.version}
                    className="flex items-start justify-between gap-3 border-b border-[#9e8244]/15 pb-2 last:border-b-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <p className="font-mono text-[10px] text-[#a68a4d] uppercase">
                        v{v.version} · {v.author}
                        {v.restoredFromVersion !== undefined
                          ? ` (reverted to v${v.restoredFromVersion})`
                          : ''}
                      </p>
                      <p className="truncate font-serif text-sm text-[#ece3d0]">{v.title}</p>
                      <p className="line-clamp-2 font-serif text-[11px] text-[#9c92a6]">
                        {v.content}
                      </p>
                    </div>
                    {!isImmutable && v.version !== versions[versions.length - 1]?.version && (
                      <button
                        type="button"
                        data-testid={`book-revert-v${v.version}`}
                        disabled={saving}
                        onClick={() => handleRevert(v.version)}
                        className="shrink-0 cursor-pointer rounded border border-[#9e8244]/40 px-2.5 py-1 font-mono text-[10px] uppercase text-[#c9aa63] hover:bg-[#9e8244]/20 disabled:opacity-40"
                      >
                        Revert
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}

            {error && <p className="mt-3 text-sm text-[#d4a855]">{error}</p>}
          </>
        ) : (
          <form onSubmit={handleSave}>
            <div className="mb-4 flex items-baseline justify-between">
              <h2 className="font-serif text-xl text-[#f2ead8]">Edit this book</h2>
              <span className="text-[10px] tracking-[0.2em] text-[#a68a4d] uppercase">
                Saved permanently for everyone
              </span>
            </div>

            <input
              type="text"
              maxLength={BOOK_TITLE_MAX_LEN}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Book title"
              className="mb-3 w-full rounded border border-[#9e8244]/30 bg-[#09070d] px-4 py-2.5 font-serif text-lg text-[#f2ead8] outline-none focus:border-[#b89752]"
            />

            <textarea
              autoFocus
              rows={9}
              maxLength={BOOK_CONTENT_MAX_LEN}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Write whatever you wish inside these pages..."
              className="w-full resize-y rounded border border-[#9e8244]/25 bg-[#09070d] p-4 font-serif text-base leading-relaxed text-[#ece3d0] outline-none focus:border-[#b89752]"
            />

            <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
              <input
                type="text"
                maxLength={BOOK_AUTHOR_MAX_LEN}
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                placeholder="Author / signature (optional)"
                className="w-60 border-b border-[#9e8244]/35 bg-transparent py-1 font-serif text-sm text-[#ece3d0] placeholder-[#786d80] outline-none focus:border-[#b89752]"
              />

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setEditing(false)}
                  className="cursor-pointer px-3 py-2 text-xs tracking-wider text-[#9c92a6] uppercase hover:text-[#f2ead8]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!title.trim() || !content.trim() || saving}
                  className="cursor-pointer rounded bg-[#9e8244] px-5 py-2 text-xs font-medium tracking-wider text-[#0c0910] uppercase transition hover:bg-[#b89752] disabled:opacity-40"
                >
                  {saving ? 'Saving...' : 'Save to shelf'}
                </button>
              </div>
            </div>

            {error && <p className="mt-3 text-sm text-[#d4a855]">{error}</p>}
          </form>
        )}
      </div>
    </div>
  );
}
import { useEffect, useState } from 'react';
import {
  BOOK_AUTHOR_MAX_LEN,
  BOOK_CONTENT_MAX_LEN,
  BOOK_TITLE_MAX_LEN,
} from '../lib/moderation';
import { saveBookEdit } from '../lib/supabase';
import { useVeyluneStore } from '../store/useVeyluneStore';

function relockCanvas() {
  const canvas = document.querySelector('canvas');
  if (canvas && typeof canvas.requestPointerLock === 'function') {
    Promise.resolve(canvas.requestPointerLock()).catch(() => {});
  }
}

export function BookReader() {
  const book = useVeyluneStore((s) => s.openBook);
  const closeBook = useVeyluneStore((s) => s.closeBook);
  const upsertLocalBook = useVeyluneStore((s) => s.upsertLocalBook);
  const triggerInkThingFromBook = useVeyluneStore((s) => s.triggerInkThingFromBook);

  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [content, setContent] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!book) return;
    setEditing(false);
    setTitle(book.title);
    setAuthor(book.isEdited ? book.author : '');
    setContent(book.content);
    setError(null);
    setSaving(false);
  }, [book]);

  if (!book) return null;

  function handleClose() {
    setEditing(false);
    setError(null);
    closeBook();
    relockCanvas();
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!book || !title.trim() || !content.trim() || saving) return;

    setSaving(true);
    setError(null);

    const res = await saveBookEdit({
      book_key: book.bookKey,
      chunk_x: book.cx,
      chunk_z: book.cz,
      shelf_id: book.shelfId,
      side: book.side,
      row_idx: book.row,
      col_idx: book.col,
      title,
      author: author.trim() || null,
      content,
    });

    setSaving(false);

    if (res.error || !res.book) {
      setError(res.error || 'Could not save book edit.');
      return;
    }

    upsertLocalBook(res.book);
    triggerInkThingFromBook(book.bookKey, true, 'written');
    closeBook();
    relockCanvas();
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

            <div className="mt-8 flex items-center justify-between gap-4 border-t border-[#9e8244]/20 pt-5">
              <button
                type="button"
                onClick={() => setEditing(true)}
                className="cursor-pointer rounded border border-[#9e8244]/45 px-4 py-1.5 text-xs tracking-widest text-[#c9aa63] uppercase transition hover:bg-[#9e8244]/20"
              >
                Edit book
              </button>
              <button
                type="button"
                onClick={handleClose}
                className="cursor-pointer rounded border border-[#9e8244]/35 px-4 py-1.5 text-xs tracking-widest text-[#ece3d0] uppercase transition hover:bg-[#9e8244]/20"
              >
                Return to shelf
              </button>
            </div>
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
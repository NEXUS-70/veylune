-- Step 3.3: Extend vertical floor coordinate (`chunk_y`) across DB persistence.
-- Preserves all existing floor 0 letters, world_states, and books via DEFAULT 0.

ALTER TABLE public.letters
  ADD COLUMN IF NOT EXISTS chunk_y integer NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS letters_chunk_xyz_idx
  ON public.letters (chunk_x, chunk_y, chunk_z);

ALTER TABLE public.world_states
  ADD COLUMN IF NOT EXISTS chunk_y integer NOT NULL DEFAULT 0;

ALTER TABLE public.books
  ADD COLUMN IF NOT EXISTS chunk_y integer NOT NULL DEFAULT 0;

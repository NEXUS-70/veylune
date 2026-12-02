-- Step 2.16: Anonymous player progress persistence (Ledger, wards, read letters, tasks)
-- USER ACTION REQUIRED: Run this migration in the Supabase SQL Editor (or `supabase db push`),
-- and ensure Authentication -> Providers -> Anonymous Sign-Ins is enabled in your Supabase dashboard.
-- Never commit secrets; client access uses only the public anon key gated by strict owner RLS.

CREATE TABLE IF NOT EXISTS public.player_progress (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  read_anchor_ids text[] NOT NULL DEFAULT '{}',
  read_letter_counts jsonb NOT NULL DEFAULT '{}'::jsonb,
  ledger_lines jsonb NOT NULL DEFAULT '{}'::jsonb,
  task_state jsonb NOT NULL DEFAULT '{}'::jsonb,
  wards jsonb NOT NULL DEFAULT '[]'::jsonb,
  shown_hints jsonb NOT NULL DEFAULT '{}'::jsonb,
  secret_letters jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.player_progress ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS player_progress_select_own ON public.player_progress;
CREATE POLICY player_progress_select_own
  ON public.player_progress
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS player_progress_insert_own
  ON public.player_progress;
CREATE POLICY player_progress_insert_own
  ON public.player_progress
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS player_progress_update_own
  ON public.player_progress;
CREATE POLICY player_progress_update_own
  ON public.player_progress
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

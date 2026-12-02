-- Step 5.1: Community moderation, report queue, auto-hide (>=3 reports), rate limits & strict RLS.
-- USER ACTION REQUIRED: Run this migration in the Supabase SQL Editor (or `supabase db push`).
-- Never commit secrets; client access uses only the public anon key gated by strict RLS.

-- 1. Moderation metadata & server-enforced text constraints on letters
ALTER TABLE public.letters
  ADD COLUMN IF NOT EXISTS author_id uuid REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
  ADD COLUMN IF NOT EXISTS device_hash text,
  ADD COLUMN IF NOT EXISTS report_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS is_hidden boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS review_status text NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS reviewed_at timestamptz;

ALTER TABLE public.letters
  DROP CONSTRAINT IF EXISTS letters_body_len_chk,
  ADD CONSTRAINT letters_body_len_chk CHECK (char_length(btrim(body)) BETWEEN 3 AND 1200),
  DROP CONSTRAINT IF EXISTS letters_sig_len_chk,
  ADD CONSTRAINT letters_sig_len_chk CHECK (signature IS NULL OR char_length(btrim(signature)) <= 48),
  DROP CONSTRAINT IF EXISTS letters_no_links_chk,
  ADD CONSTRAINT letters_no_links_chk CHECK (
    NOT (body ~* '(https?://|ftp://|www\.|discord\.gg|bit\.ly)')
    AND (signature IS NULL OR NOT (signature ~* '(https?://|ftp://|www\.|discord\.gg|bit\.ly)'))
  ),
  DROP CONSTRAINT IF EXISTS letters_review_status_chk,
  ADD CONSTRAINT letters_review_status_chk CHECK (review_status IN ('active', 'pending_review', 'approved', 'removed'));

CREATE INDEX IF NOT EXISTS letters_moderation_queue_idx
  ON public.letters (is_hidden, report_count DESC, created_at DESC);

-- 2. Moderation metadata & text constraints on books
ALTER TABLE public.books
  ADD COLUMN IF NOT EXISTS author_id uuid REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
  ADD COLUMN IF NOT EXISTS device_hash text,
  ADD COLUMN IF NOT EXISTS report_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS is_hidden boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS review_status text NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS reviewed_at timestamptz;

ALTER TABLE public.books
  DROP CONSTRAINT IF EXISTS books_title_len_chk,
  ADD CONSTRAINT books_title_len_chk CHECK (char_length(btrim(title)) BETWEEN 1 AND 120),
  DROP CONSTRAINT IF EXISTS books_author_len_chk,
  ADD CONSTRAINT books_author_len_chk CHECK (author IS NULL OR char_length(btrim(author)) <= 48),
  DROP CONSTRAINT IF EXISTS books_content_len_chk,
  ADD CONSTRAINT books_content_len_chk CHECK (char_length(btrim(content)) BETWEEN 1 AND 12000),
  DROP CONSTRAINT IF EXISTS books_no_links_chk,
  ADD CONSTRAINT books_no_links_chk CHECK (
    NOT (title ~* '(https?://|ftp://|www\.|discord\.gg|bit\.ly)')
    AND NOT (content ~* '(https?://|ftp://|www\.|discord\.gg|bit\.ly)')
  );

-- 3. Dedicated player reports table (1 report per reporter per item)
CREATE TABLE IF NOT EXISTS public.content_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  target_kind text NOT NULL CHECK (target_kind IN ('letter', 'book')),
  target_id text NOT NULL,
  reporter_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),
  reporter_device text,
  reason text NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 3 AND 240),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (target_kind, target_id, reporter_id)
);

CREATE INDEX IF NOT EXISTS content_reports_target_idx
  ON public.content_reports (target_kind, target_id, created_at DESC);

-- Auto-increment report_count and auto-hide once >= 3 unique reports arrive
CREATE OR REPLACE FUNCTION public.handle_content_report_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.target_kind = 'letter' THEN
    UPDATE public.letters
    SET
      report_count = COALESCE(report_count, 0) + 1,
      is_hidden = CASE WHEN COALESCE(report_count, 0) + 1 >= 3 THEN true ELSE is_hidden END,
      review_status = CASE WHEN COALESCE(report_count, 0) + 1 >= 3 THEN 'pending_review' ELSE review_status END
    WHERE id::text = NEW.target_id;
  ELSIF NEW.target_kind = 'book' THEN
    UPDATE public.books
    SET
      report_count = COALESCE(report_count, 0) + 1,
      is_hidden = CASE WHEN COALESCE(report_count, 0) + 1 >= 3 THEN true ELSE is_hidden END,
      review_status = CASE WHEN COALESCE(report_count, 0) + 1 >= 3 THEN 'pending_review' ELSE review_status END
    WHERE book_key = NEW.target_id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_content_reports_after_insert ON public.content_reports;
CREATE TRIGGER trg_content_reports_after_insert
  AFTER INSERT ON public.content_reports
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_content_report_insert();

-- Helper: SQL-side per-account rate limit (max 6 writes per 10 min)
CREATE OR REPLACE FUNCTION public.can_user_submit_letter(uid uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE((
    SELECT count(*) < 6
    FROM public.letters
    WHERE author_id = uid
      AND created_at > now() - interval '10 minutes'
  ), true);
$$;

-- Helper: admin check from signed Supabase JWT app_metadata.role = 'admin'
CREATE OR REPLACE FUNCTION public.is_library_admin()
RETURNS boolean
LANGUAGE sql
STABLE
AS $$
  SELECT COALESCE((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin', false);
$$;

-- 4. Enable strict RLS across community tables
ALTER TABLE public.letters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.books ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.content_reports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS letters_public_select_visible ON public.letters;
CREATE POLICY letters_public_select_visible
  ON public.letters
  FOR SELECT
  TO anon, authenticated
  USING (
    (is_hidden = false AND report_count < 3)
    OR author_id = auth.uid()
    OR public.is_library_admin()
  );

DROP POLICY IF EXISTS letters_auth_insert_moderated ON public.letters;
CREATE POLICY letters_auth_insert_moderated
  ON public.letters
  FOR INSERT
  TO authenticated
  WITH CHECK (
    author_id = auth.uid()
    AND is_hidden = false
    AND report_count = 0
    AND review_status = 'active'
    AND public.can_user_submit_letter(auth.uid())
  );

DROP POLICY IF EXISTS letters_admin_update_review ON public.letters;
CREATE POLICY letters_admin_update_review
  ON public.letters
  FOR UPDATE
  TO authenticated
  USING (public.is_library_admin())
  WITH CHECK (public.is_library_admin());

DROP POLICY IF EXISTS books_public_select_visible ON public.books;
CREATE POLICY books_public_select_visible
  ON public.books
  FOR SELECT
  TO anon, authenticated
  USING (
    (is_hidden = false AND report_count < 3)
    OR author_id = auth.uid()
    OR public.is_library_admin()
  );

DROP POLICY IF EXISTS books_auth_write_moderated ON public.books;
CREATE POLICY books_auth_write_moderated
  ON public.books
  FOR INSERT
  TO authenticated
  WITH CHECK (
    author_id = auth.uid()
    AND is_hidden = false
    AND report_count = 0
    AND review_status = 'active'
  );

DROP POLICY IF EXISTS books_admin_or_owner_update ON public.books;
CREATE POLICY books_admin_or_owner_update
  ON public.books
  FOR UPDATE
  TO authenticated
  USING (author_id = auth.uid() OR public.is_library_admin())
  WITH CHECK (
    (author_id = auth.uid() AND is_hidden = false AND report_count = 0)
    OR public.is_library_admin()
  );

DROP POLICY IF EXISTS content_reports_auth_insert ON public.content_reports;
CREATE POLICY content_reports_auth_insert
  ON public.content_reports
  FOR INSERT
  TO authenticated
  WITH CHECK (reporter_id = auth.uid());

DROP POLICY IF EXISTS content_reports_select_own_or_admin ON public.content_reports;
CREATE POLICY content_reports_select_own_or_admin
  ON public.content_reports
  FOR SELECT
  TO authenticated
  USING (reporter_id = auth.uid() OR public.is_library_admin());

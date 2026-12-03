-- Step 5.2 & 5.3: Shared book_versions, save_book_edit RPC, server-side word filter,
--               gift_candles, room_echoes, and dedicated room-only world_states RLS.
-- DO NOT RUN AUTOMATICALLY AGAINST LIVE: apply manually after reviewing PGlite test output.

-- ============================================================================
-- 0. Server-side Moderation Helper (mirrors src/lib/moderation.ts filter/links)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.normalize_moderation_text(raw_text text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  s text;
BEGIN
  IF raw_text IS NULL THEN
    RETURN '';
  END IF;
  -- Strip common zero-width chars, lowercase, map leetspeak (@4->a, 0->o, 1!|->i, 3->e, $5->s, 7->t)
  s := lower(regexp_replace(raw_text, '[\u200B-\u200D\uFEFF]', '', 'g'));
  s := translate(s, '@401!|3$57', 'aaoiiiesst');
  s := regexp_replace(s, '[^a-z0-9\s]+', ' ', 'g');
  -- Collapse 3+ repeated characters down to 2 (mirrors /(.)\1{2,}/g -> '$1$1')
  s := regexp_replace(s, '(.)\1{2,}', '\1\1', 'g');
  s := btrim(regexp_replace(s, '\s+', ' ', 'g'));
  RETURN s;
END;
$$;

CREATE OR REPLACE FUNCTION public.find_blocked_moderation_term(raw_text text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  norm text;
  term text;
  spaced_rx text;
  terms constant text[] := ARRAY[
    'nigger', 'nigga', 'faggot', 'fag', 'kike', 'chink', 'spic', 'wetback',
    'tranny', 'retard', 'retarded', 'cunt', 'whore', 'slut', 'bitch', 'asshole',
    'motherfucker', 'fuck', 'fucker', 'fucking', 'facker', 'fck', 'shithead',
    'bullshit', 'kys', 'kill yourself', 'kill urself', 'hang yourself',
    'doxx', 'swatting', 'porn', 'viagra', 'crypto giveaway'
  ];
BEGIN
  norm := public.normalize_moderation_text(raw_text);
  IF norm = '' THEN
    RETURN NULL;
  END IF;

  FOREACH term IN ARRAY terms LOOP
    IF position(' ' IN term) > 0 THEN
      IF position(term IN norm) > 0 THEN
        RETURN term;
      END IF;
    ELSE
      -- Match whole term OR single-letter spaced obfuscation ("f u c k", "a f u c k")
      spaced_rx := '(?:^|\s)' || regexp_replace(term, '(.)', '\1\s*', 'g') || '(?=$|\s)';
      IF norm ~ spaced_rx THEN
        RETURN term;
      END IF;
    END IF;
  END LOOP;

  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.assert_moderation_text_allowed(raw_text text, field_label text)
RETURNS void
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  matched_term text;
BEGIN
  IF raw_text IS NULL OR btrim(raw_text) = '' THEN
    RETURN;
  END IF;

  IF raw_text ~* '(\y(?:https?://|ftp://|mailto:|www\.|[a-z0-9-]{2,}\.(?:com|net|org|io|gg|me|tv|xyz|info|biz|co|app|dev|uk|ru|cn)(?:/|\y)|\d{1,3}(?:\.\d{1,3}){3})\y|\ydiscord\s*\.\s*gg\y|\yt\s*\.\s*me\y|\ybit\s*\.\s*ly\y)' THEN
    RAISE EXCEPTION 'Links and external addresses are not allowed in %.', field_label;
  END IF;

  matched_term := public.find_blocked_moderation_term(raw_text);
  IF matched_term IS NOT NULL THEN
    RAISE EXCEPTION 'Abusive wording is not permitted in %.', field_label;
  END IF;
END;
$$;

-- Enforce word filter + link check server-side on letters writes cleanly without breaking report increments
CREATE OR REPLACE FUNCTION public.guard_letters_moderation_write()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  PERFORM public.assert_moderation_text_allowed(NEW.body, 'letters');
  PERFORM public.assert_moderation_text_allowed(NEW.signature, 'letter signature');
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_letters_moderation_guard ON public.letters;
CREATE TRIGGER trg_letters_moderation_guard
  BEFORE INSERT OR UPDATE OF body, signature ON public.letters
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_letters_moderation_write();

-- ============================================================================
-- 1. Step 5.2: book_versions (NO client INSERT policy), save_book_edit RPC,
--              and books lock-down (no player UPDATE or direct INSERT)
-- ============================================================================
-- Remove temporary helper column if present from draft iteration
ALTER TABLE public.books
  DROP COLUMN IF EXISTS last_restored_from_version;

-- Identical length, link, and immutable-key constraints on books (NOT VALID for existing rows)
ALTER TABLE public.books
  DROP CONSTRAINT IF EXISTS books_title_len_chk,
  ADD CONSTRAINT books_title_len_chk CHECK (char_length(btrim(title)) BETWEEN 1 AND 120) NOT VALID,
  DROP CONSTRAINT IF EXISTS books_author_len_chk,
  ADD CONSTRAINT books_author_len_chk CHECK (author IS NULL OR char_length(btrim(author)) <= 48) NOT VALID,
  DROP CONSTRAINT IF EXISTS books_content_len_chk,
  ADD CONSTRAINT books_content_len_chk CHECK (char_length(btrim(content)) BETWEEN 1 AND 12000) NOT VALID,
  DROP CONSTRAINT IF EXISTS books_no_links_chk,
  ADD CONSTRAINT books_no_links_chk CHECK (
    NOT (title ~* '(https?://|ftp://|www\.|discord\.gg|bit\.ly|t\.me)')
    AND (author IS NULL OR NOT (author ~* '(https?://|ftp://|www\.|discord\.gg|bit\.ly|t\.me)'))
    AND NOT (content ~* '(https?://|ftp://|www\.|discord\.gg|bit\.ly|t\.me)')
  ) NOT VALID,
  DROP CONSTRAINT IF EXISTS books_mutable_target_chk,
  ADD CONSTRAINT books_mutable_target_chk CHECK (
    book_key <> '0_0_shelf_0_sp_r3_c6'
    AND book_key !~ '^(anchor_|lore_|secret_|first_)'
  ) NOT VALID;

CREATE TABLE IF NOT EXISTS public.book_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  book_key text NOT NULL,
  version integer NOT NULL CHECK (version >= 1),
  title text NOT NULL,
  author text,
  content text NOT NULL,
  restored_from_version integer,
  editor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (book_key, version),
  CONSTRAINT book_versions_title_len_chk CHECK (char_length(btrim(title)) BETWEEN 1 AND 120),
  CONSTRAINT book_versions_author_len_chk CHECK (author IS NULL OR char_length(btrim(author)) <= 48),
  CONSTRAINT book_versions_content_len_chk CHECK (char_length(btrim(content)) BETWEEN 1 AND 12000),
  CONSTRAINT book_versions_no_links_chk CHECK (
    NOT (title ~* '(https?://|ftp://|www\.|discord\.gg|bit\.ly|t\.me)')
    AND (author IS NULL OR NOT (author ~* '(https?://|ftp://|www\.|discord\.gg|bit\.ly|t\.me)'))
    AND NOT (content ~* '(https?://|ftp://|www\.|discord\.gg|bit\.ly|t\.me)')
  ),
  CONSTRAINT book_versions_mutable_target_chk CHECK (
    book_key <> '0_0_shelf_0_sp_r3_c6'
    AND book_key !~ '^(anchor_|lore_|secret_|first_)'
  )
);

CREATE INDEX IF NOT EXISTS book_versions_key_ver_idx
  ON public.book_versions (book_key, version DESC);

-- Strict RLS on book_versions: READ ONLY by clients; writable ONLY via SECURITY DEFINER save_book_edit()
ALTER TABLE public.book_versions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS book_versions_auth_insert ON public.book_versions;
DROP POLICY IF EXISTS book_versions_public_select ON public.book_versions;
CREATE POLICY book_versions_public_select
  ON public.book_versions
  FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.books b
      WHERE b.book_key = book_versions.book_key
        AND (
          (b.is_hidden = false AND b.report_count < 3)
          OR b.author_id = auth.uid()
          OR public.is_library_admin()
        )
    )
    OR NOT EXISTS (
      SELECT 1 FROM public.books b WHERE b.book_key = book_versions.book_key
    )
  );

-- Internal rate log for save_book_edit (max 10 edits/min/user); zero client access
CREATE TABLE IF NOT EXISTS public.book_edit_rate_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS book_edit_rate_user_idx
  ON public.book_edit_rate_log (user_id, created_at DESC);

ALTER TABLE public.book_edit_rate_log ENABLE ROW LEVEL SECURITY;

-- Remove old draft triggers & direct player INSERT/UPDATE policies on books.
-- Only save_book_edit() (for players) and books_admin_update_review (for is_library_admin()) mutate books.
DROP TRIGGER IF EXISTS trg_books_guard_update ON public.books;
DROP FUNCTION IF EXISTS public.guard_books_update();
DROP TRIGGER IF EXISTS trg_books_record_version ON public.books;
DROP FUNCTION IF EXISTS public.record_book_version_snapshot();

DROP POLICY IF EXISTS books_auth_write_moderated ON public.books;
DROP POLICY IF EXISTS books_admin_or_owner_update ON public.books;
DROP POLICY IF EXISTS books_admin_update_review ON public.books;
CREATE POLICY books_admin_update_review
  ON public.books
  FOR UPDATE
  TO authenticated
  USING (public.is_library_admin())
  WITH CHECK (public.is_library_admin());

-- Also ensure column protection via BEFORE UPDATE trigger in case an admin or internal hook calls UPDATE
CREATE OR REPLACE FUNCTION public.guard_books_direct_update()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF pg_trigger_depth() > 1
     AND NEW.report_count = COALESCE(OLD.report_count, 0) + 1
     AND NEW.author_id IS NOT DISTINCT FROM OLD.author_id
     AND NEW.book_key = OLD.book_key THEN
    RETURN NEW;
  END IF;

  IF current_setting('app.via_save_book_edit', true) = '1' THEN
    RETURN NEW;
  END IF;

  IF public.is_library_admin() THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'Direct updates on public.books are restricted; use save_book_edit() or admin review.';
END;
$$;

DROP TRIGGER IF EXISTS trg_books_guard_direct_update ON public.books;
CREATE TRIGGER trg_books_guard_direct_update
  BEFORE UPDATE ON public.books
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_books_direct_update();

-- Canonical SECURITY DEFINER RPC for collaborative edits & version reverts on public.books
CREATE OR REPLACE FUNCTION public.save_book_edit(
  p_book_key text,
  p_title text,
  p_author text DEFAULT NULL,
  p_content text DEFAULT '',
  p_restore_from_version integer DEFAULT NULL,
  p_chunk_x integer DEFAULT 0,
  p_chunk_y integer DEFAULT 0,
  p_chunk_z integer DEFAULT 0,
  p_shelf_id text DEFAULT '',
  p_side integer DEFAULT 0,
  p_row_idx integer DEFAULT 0,
  p_col_idx integer DEFAULT 0,
  p_baseline_title text DEFAULT NULL,
  p_baseline_author text DEFAULT NULL,
  p_baseline_content text DEFAULT NULL
)
RETURNS SETOF public.books
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_clean_title text;
  v_clean_author text;
  v_clean_content text;
  v_existing public.books%ROWTYPE;
  v_has_existing boolean := false;
  v_recent_edits integer;
  v_next_ver integer;
  v_target_ver public.book_versions%ROWTYPE;
  v_saved public.books%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required to edit books.';
  END IF;

  IF p_book_key IS NULL OR btrim(p_book_key) = ''
     OR p_book_key = '0_0_shelf_0_sp_r3_c6'
     OR p_book_key ~ '^(anchor_|lore_|secret_|first_)' THEN
    RAISE EXCEPTION 'Immutable story volume cannot be altered (%).', p_book_key;
  END IF;

  v_clean_title := btrim(COALESCE(p_title, ''));
  v_clean_author := NULLIF(btrim(COALESCE(p_author, '')), '');
  v_clean_content := btrim(COALESCE(p_content, ''));

  IF char_length(v_clean_title) < 1 OR char_length(v_clean_title) > 120 THEN
    RAISE EXCEPTION 'Book title must be between 1 and 120 characters.';
  END IF;
  IF v_clean_author IS NOT NULL AND char_length(v_clean_author) > 48 THEN
    RAISE EXCEPTION 'Book author must be 48 characters or fewer.';
  END IF;
  IF char_length(v_clean_content) < 1 OR char_length(v_clean_content) > 12000 THEN
    RAISE EXCEPTION 'Book content must be between 1 and 12000 characters.';
  END IF;

  PERFORM public.assert_moderation_text_allowed(v_clean_title, 'book title');
  PERFORM public.assert_moderation_text_allowed(v_clean_author, 'book author');
  PERFORM public.assert_moderation_text_allowed(v_clean_content, 'book content');

  -- Per-user rate limit: max 10 edits per 60 seconds
  DELETE FROM public.book_edit_rate_log
  WHERE created_at < now() - interval '2 minutes';

  SELECT count(*)
  INTO v_recent_edits
  FROM public.book_edit_rate_log
  WHERE user_id = v_uid
    AND created_at > now() - interval '60 seconds';

  IF v_recent_edits >= 10 THEN
    RAISE EXCEPTION 'Rate limit exceeded for book edits (max 10 per minute).';
  END IF;

  INSERT INTO public.book_edit_rate_log (user_id) VALUES (v_uid);

  SELECT * INTO v_existing
  FROM public.books
  WHERE book_key = p_book_key
  FOR UPDATE;
  v_has_existing := FOUND;

  IF v_has_existing AND (
     v_existing.is_hidden = true
     OR v_existing.report_count >= 3
     OR v_existing.review_status IN ('pending_review', 'removed')
  ) THEN
    RAISE EXCEPTION 'Hidden or under-review books cannot be edited.';
  END IF;

  -- Seed v1 original baseline if this is the first DB edit and caller provided baseline
  IF NOT EXISTS (SELECT 1 FROM public.book_versions WHERE book_key = p_book_key) THEN
    IF v_has_existing THEN
      INSERT INTO public.book_versions (book_key, version, title, author, content, editor_id)
      VALUES (p_book_key, 1, v_existing.title, v_existing.author, v_existing.content, v_existing.author_id);
    ELSIF p_baseline_content IS NOT NULL AND btrim(COALESCE(p_baseline_title, '')) <> '' THEN
      PERFORM public.assert_moderation_text_allowed(p_baseline_title, 'baseline title');
      PERFORM public.assert_moderation_text_allowed(p_baseline_author, 'baseline author');
      PERFORM public.assert_moderation_text_allowed(p_baseline_content, 'baseline content');
      INSERT INTO public.book_versions (book_key, version, title, author, content, editor_id)
      VALUES (
        p_book_key,
        1,
        btrim(p_baseline_title),
        NULLIF(btrim(COALESCE(p_baseline_author, '')), ''),
        btrim(p_baseline_content),
        NULL
      );
    END IF;
  END IF;

  SELECT COALESCE(MAX(version), 0) + 1
  INTO v_next_ver
  FROM public.book_versions
  WHERE book_key = p_book_key;

  IF p_restore_from_version IS NOT NULL THEN
    SELECT * INTO v_target_ver
    FROM public.book_versions
    WHERE book_key = p_book_key AND version = p_restore_from_version;
    IF NOT FOUND OR p_restore_from_version >= v_next_ver THEN
      RAISE EXCEPTION 'Target version % does not exist for book %.', p_restore_from_version, p_book_key;
    END IF;
    -- Revert uses canonical stored version content so restored_from_version cannot be spoofed
    v_clean_title := v_target_ver.title;
    v_clean_author := v_target_ver.author;
    v_clean_content := v_target_ver.content;
  END IF;

  PERFORM set_config('app.via_save_book_edit', '1', true);

  IF v_has_existing THEN
    UPDATE public.books
    SET
      title = v_clean_title,
      author = v_clean_author,
      content = v_clean_content,
      updated_at = now()
    WHERE book_key = p_book_key
    RETURNING * INTO v_saved;
  ELSE
    INSERT INTO public.books (
      book_key,
      chunk_x,
      chunk_y,
      chunk_z,
      shelf_id,
      side,
      row_idx,
      col_idx,
      title,
      author,
      content,
      author_id,
      updated_at
    )
    VALUES (
      p_book_key,
      COALESCE(p_chunk_x, 0),
      COALESCE(p_chunk_y, 0),
      COALESCE(p_chunk_z, 0),
      COALESCE(p_shelf_id, ''),
      COALESCE(p_side, 0),
      COALESCE(p_row_idx, 0),
      COALESCE(p_col_idx, 0),
      v_clean_title,
      v_clean_author,
      v_clean_content,
      v_uid,
      now()
    )
    RETURNING * INTO v_saved;
  END IF;

  INSERT INTO public.book_versions (
    book_key,
    version,
    title,
    author,
    content,
    restored_from_version,
    editor_id
  )
  VALUES (
    p_book_key,
    v_next_ver,
    v_clean_title,
    v_clean_author,
    v_clean_content,
    p_restore_from_version,
    v_uid
  );

  RETURN NEXT v_saved;
  RETURN;
END;
$$;

REVOKE ALL ON FUNCTION public.save_book_edit(text, text, text, text, integer, integer, integer, integer, text, integer, integer, integer, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.save_book_edit(text, text, text, text, integer, integer, integer, integer, text, integer, integer, integer, text, text, text) TO authenticated;

-- ============================================================================
-- 2. Step 5.3: Time-Capsule Expiry on letters (diff-matched with 20261203_01)
-- ============================================================================
-- Time capsules in Veylune appear immediately and VANISH after expires_at
-- (`isTimeCapsuleExpired`: expires_at <= now() => hidden).
ALTER TABLE public.letters
  ADD COLUMN IF NOT EXISTS expires_at timestamptz;

CREATE INDEX IF NOT EXISTS letters_expires_at_idx
  ON public.letters (expires_at)
  WHERE expires_at IS NOT NULL;

DROP POLICY IF EXISTS letters_public_select_visible ON public.letters;
CREATE POLICY letters_public_select_visible
  ON public.letters
  FOR SELECT
  TO anon, authenticated
  USING (
    (
      is_hidden = false
      AND report_count < 3
      AND (expires_at IS NULL OR expires_at > now())
    )
    OR author_id = auth.uid()
    OR public.is_library_admin()
  );

-- ============================================================================
-- 3. Step 5.3: Shared Gift Candles (other-player claim only + forced 90s)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.gift_candles (
  id text PRIMARY KEY,
  chunk_x integer NOT NULL,
  chunk_y integer NOT NULL DEFAULT 0,
  chunk_z integer NOT NULL,
  letter_id text,
  giver_id uuid REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
  warmth_sec integer NOT NULL DEFAULT 90 CHECK (warmth_sec = 90),
  active boolean NOT NULL DEFAULT true,
  claimed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  claimed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS gift_candles_chunk_idx
  ON public.gift_candles (chunk_x, chunk_y, chunk_z, active);

ALTER TABLE public.gift_candles ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.guard_gift_candles_write()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.warmth_sec IS DISTINCT FROM 90 THEN
      RAISE EXCEPTION 'gift_candles warmth_sec must equal 90 on insert.';
    END IF;
    NEW.giver_id := auth.uid();
    NEW.warmth_sec := 90;
    NEW.active := true;
    NEW.claimed_by := NULL;
    NEW.claimed_at := NULL;
    RETURN NEW;
  END IF;

  IF public.is_library_admin() THEN
    RETURN NEW;
  END IF;

  IF OLD.active IS DISTINCT FROM true OR OLD.claimed_by IS NOT NULL THEN
    RAISE EXCEPTION 'This gift candle has already been claimed.';
  END IF;

  IF OLD.giver_id IS NULL OR OLD.giver_id = auth.uid() THEN
    RAISE EXCEPTION 'You cannot claim your own gift candle.';
  END IF;

  IF NEW.id <> OLD.id
     OR NEW.chunk_x <> OLD.chunk_x
     OR NEW.chunk_y <> OLD.chunk_y
     OR NEW.chunk_z <> OLD.chunk_z
     OR NEW.letter_id IS DISTINCT FROM OLD.letter_id
     OR NEW.giver_id IS DISTINCT FROM OLD.giver_id
     OR NEW.warmth_sec <> OLD.warmth_sec THEN
    RAISE EXCEPTION 'Gift candle metadata cannot be modified while claiming.';
  END IF;

  NEW.active := false;
  NEW.claimed_by := auth.uid();
  NEW.claimed_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_gift_candles_guard ON public.gift_candles;
CREATE TRIGGER trg_gift_candles_guard
  BEFORE INSERT OR UPDATE ON public.gift_candles
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_gift_candles_write();

DROP POLICY IF EXISTS gift_candles_public_select ON public.gift_candles;
CREATE POLICY gift_candles_public_select
  ON public.gift_candles
  FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS gift_candles_auth_insert ON public.gift_candles;
CREATE POLICY gift_candles_auth_insert
  ON public.gift_candles
  FOR INSERT
  TO authenticated
  WITH CHECK (
    giver_id = auth.uid()
    AND warmth_sec = 90
    AND active = true
    AND claimed_by IS NULL
  );

DROP POLICY IF EXISTS gift_candles_auth_claim ON public.gift_candles;
CREATE POLICY gift_candles_auth_claim
  ON public.gift_candles
  FOR UPDATE
  TO authenticated
  USING (
    active = true
    AND claimed_by IS NULL
    AND giver_id IS NOT NULL
    AND giver_id <> auth.uid()
  )
  WITH CHECK (
    (
      active = false
      AND claimed_by = auth.uid()
      AND giver_id IS NOT NULL
      AND giver_id <> auth.uid()
    )
    OR public.is_library_admin()
  );

-- ============================================================================
-- 4. Step 5.3: Anonymous Room Echoes (delete-on-insert >1h, rate limit, UPDATE)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.room_echoes (
  id text PRIMARY KEY CHECK (
    octet_length(id) BETWEEN 6 AND 128
    AND (id LIKE 'echo_chair:%' OR id LIKE 'echo_step:%')
  ),
  kind text NOT NULL CHECK (kind IN ('chair', 'footstep')),
  chunk_x integer NOT NULL,
  chunk_y integer NOT NULL DEFAULT 0,
  chunk_z integer NOT NULL,
  chair_id text CHECK (chair_id IS NULL OR octet_length(chair_id) <= 96),
  emitter_id uuid REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '30 minutes')
);

CREATE INDEX IF NOT EXISTS room_echoes_chunk_active_idx
  ON public.room_echoes (chunk_x, chunk_y, chunk_z, expires_at DESC);

CREATE TABLE IF NOT EXISTS public.room_echo_rate_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS room_echo_rate_user_idx
  ON public.room_echo_rate_log (user_id, created_at DESC);

ALTER TABLE public.room_echo_rate_log ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.guard_room_echoes_write()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  recent_count integer;
BEGIN
  IF auth.uid() IS NULL AND NOT public.is_library_admin() THEN
    RAISE EXCEPTION 'Authentication required to emit room echoes.';
  END IF;

  IF NOT public.is_library_admin() THEN
    DELETE FROM public.room_echo_rate_log
    WHERE created_at < now() - interval '2 minutes';

    SELECT count(*)
    INTO recent_count
    FROM public.room_echo_rate_log
    WHERE user_id = auth.uid()
      AND created_at > now() - interval '60 seconds';

    IF recent_count >= 12 THEN
      RAISE EXCEPTION 'Rate limit exceeded for room echoes (max 12 per 60s).';
    END IF;

    INSERT INTO public.room_echo_rate_log (user_id) VALUES (auth.uid());
  END IF;

  IF pg_trigger_depth() <= 1 THEN
    DELETE FROM public.room_echoes
    WHERE created_at < now() - interval '1 hour';
  END IF;

  NEW.emitter_id := COALESCE(auth.uid(), NEW.emitter_id);
  NEW.created_at := now();
  NEW.expires_at := now() + interval '30 minutes';
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_room_echoes_guard ON public.room_echoes;
CREATE TRIGGER trg_room_echoes_guard
  BEFORE INSERT OR UPDATE ON public.room_echoes
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_room_echoes_write();

ALTER TABLE public.room_echoes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS room_echoes_public_select ON public.room_echoes;
CREATE POLICY room_echoes_public_select
  ON public.room_echoes
  FOR SELECT
  TO anon, authenticated
  USING (expires_at > now());

DROP POLICY IF EXISTS room_echoes_auth_upsert ON public.room_echoes;
CREATE POLICY room_echoes_auth_upsert
  ON public.room_echoes
  FOR INSERT
  TO authenticated
  WITH CHECK (emitter_id = auth.uid());

DROP POLICY IF EXISTS room_echoes_auth_update ON public.room_echoes;
CREATE POLICY room_echoes_auth_update
  ON public.room_echoes
  FOR UPDATE
  TO authenticated
  USING (auth.uid() IS NOT NULL)
  WITH CHECK (emitter_id = auth.uid());

-- ============================================================================
-- 5. Step 5.3: Dedicated public.world_states (room lights & drawers only)
-- ============================================================================
-- Confirm updated_at column exists, state is capped (boolean <= 16 bytes),
-- NOT VALID constraints protect existing rows while enforcing strict format on new writes,
-- and rate limit = 60/min (largest single-room burst is 7 lights + up to 12 drawers).
ALTER TABLE public.world_states
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid();

ALTER TABLE public.world_states
  DROP CONSTRAINT IF EXISTS world_states_key_format_chk,
  ADD CONSTRAINT world_states_key_format_chk CHECK (
    octet_length(object_id) BETWEEN 3 AND 128
    AND kind IN ('light', 'drawer')
    AND state IS NOT NULL
    AND pg_column_size(state) <= 16
    AND object_id ~ '^-?[0-9]+_(f-?[0-9]+_)?-?[0-9]+_(chandelier|sconce_n|sconce_w|cand_[0-9]+|skull_[0-9]+|desk_[0-9]+_candles|desk_[0-9]+_d_[01]_[0-5])$'
  ) NOT VALID;

CREATE TABLE IF NOT EXISTS public.world_state_rate_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS world_state_rate_user_idx
  ON public.world_state_rate_log (user_id, created_at DESC);

ALTER TABLE public.world_state_rate_log ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.guard_world_states_write()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  recent_count integer;
BEGIN
  IF auth.uid() IS NULL AND NOT public.is_library_admin() THEN
    RAISE EXCEPTION 'Authentication required to modify world_states.';
  END IF;

  IF NOT public.is_library_admin() THEN
    DELETE FROM public.world_state_rate_log
    WHERE created_at < now() - interval '2 minutes';

    SELECT count(*)
    INTO recent_count
    FROM public.world_state_rate_log
    WHERE user_id = auth.uid()
      AND created_at > now() - interval '60 seconds';

    IF recent_count >= 60 THEN
      RAISE EXCEPTION 'Rate limit exceeded for world_states (max 60 per 60s).';
    END IF;

    INSERT INTO public.world_state_rate_log (user_id) VALUES (auth.uid());
  END IF;

  NEW.updated_by := COALESCE(auth.uid(), NEW.updated_by);
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_world_states_guard ON public.world_states;
CREATE TRIGGER trg_world_states_guard
  BEFORE INSERT OR UPDATE ON public.world_states
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_world_states_write();

ALTER TABLE public.world_states ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS world_states_public_select ON public.world_states;
CREATE POLICY world_states_public_select
  ON public.world_states
  FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS world_states_auth_insert ON public.world_states;
CREATE POLICY world_states_auth_insert
  ON public.world_states
  FOR INSERT
  TO authenticated
  WITH CHECK (
    updated_by = auth.uid()
    AND object_id ~ '^-?[0-9]+_(f-?[0-9]+_)?-?[0-9]+_(chandelier|sconce_n|sconce_w|cand_[0-9]+|skull_[0-9]+|desk_[0-9]+_candles|desk_[0-9]+_d_[01]_[0-5])$'
  );

DROP POLICY IF EXISTS world_states_auth_update ON public.world_states;
CREATE POLICY world_states_auth_update
  ON public.world_states
  FOR UPDATE
  TO authenticated
  USING (auth.uid() IS NOT NULL)
  WITH CHECK (
    updated_by = auth.uid()
    AND object_id ~ '^-?[0-9]+_(f-?[0-9]+_)?-?[0-9]+_(chandelier|sconce_n|sconce_w|cand_[0-9]+|skull_[0-9]+|desk_[0-9]+_candles|desk_[0-9]+_d_[01]_[0-5])$'
  );

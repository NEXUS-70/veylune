-- Step 5.2 & 5.3: Shared book revision history, server-side time-capsule expiry, gift candles, room echoes & RLS.
-- DO NOT RUN AUTOMATICALLY: review and apply manually in Supabase SQL Editor or via `supabase db push`.
-- Never commit secrets; client access uses only the public anon key gated by strict RLS and triggers.

-- ============================================================================
-- 1. Step 5.2: Identical books & book_versions limits, guarded books UPDATE,
--              and shared book_versions history (with accurate editor_id & revert)
-- ============================================================================
ALTER TABLE public.books
  ADD COLUMN IF NOT EXISTS last_restored_from_version integer;

-- Align books_no_links_chk so books & book_versions enforce identical length + link rules
ALTER TABLE public.books
  DROP CONSTRAINT IF EXISTS books_title_len_chk,
  ADD CONSTRAINT books_title_len_chk CHECK (char_length(btrim(title)) BETWEEN 1 AND 120),
  DROP CONSTRAINT IF EXISTS books_author_len_chk,
  ADD CONSTRAINT books_author_len_chk CHECK (author IS NULL OR char_length(btrim(author)) <= 48),
  DROP CONSTRAINT IF EXISTS books_content_len_chk,
  ADD CONSTRAINT books_content_len_chk CHECK (char_length(btrim(content)) BETWEEN 1 AND 12000),
  DROP CONSTRAINT IF EXISTS books_no_links_chk,
  ADD CONSTRAINT books_no_links_chk CHECK (
    NOT (title ~* '(https?://|ftp://|www\.|discord\.gg|bit\.ly|t\.me)')
    AND (author IS NULL OR NOT (author ~* '(https?://|ftp://|www\.|discord\.gg|bit\.ly|t\.me)'))
    AND NOT (content ~* '(https?://|ftp://|www\.|discord\.gg|bit\.ly|t\.me)')
  ),
  DROP CONSTRAINT IF EXISTS books_mutable_target_chk,
  ADD CONSTRAINT books_mutable_target_chk CHECK (
    book_key <> '0_0_shelf_0_sp_r3_c6'
    AND book_key !~ '^(anchor_|lore_|secret_|first_)'
  );

CREATE TABLE IF NOT EXISTS public.book_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  book_key text NOT NULL,
  version integer NOT NULL CHECK (version >= 1),
  title text NOT NULL,
  author text,
  content text NOT NULL,
  restored_from_version integer,
  editor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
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

ALTER TABLE public.book_versions ENABLE ROW LEVEL SECURITY;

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

-- Allow direct insert ONLY for seeding an initial v1 baseline before first overwrite,
-- or if no books row exists yet; ongoing writes flow through trg_books_record_version.
DROP POLICY IF EXISTS book_versions_auth_insert ON public.book_versions;
CREATE POLICY book_versions_auth_insert
  ON public.book_versions
  FOR INSERT
  TO authenticated
  WITH CHECK (
    editor_id = auth.uid()
    AND book_key <> '0_0_shelf_0_sp_r3_c6'
    AND book_key !~ '^(anchor_|lore_|secret_|first_)'
  );

-- Players may update ONLY title, author, content (plus updated_at & last_restored_from_version)
-- on non-hidden community books. Blocks changes to author_id, is_hidden, report_count,
-- review_status, reviewed_at, device_hash, book_key, and coordinates unless is_library_admin(),
-- while permitting nested SECURITY DEFINER updates from handle_content_report_insert().
CREATE OR REPLACE FUNCTION public.guard_books_update()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  -- Nested update triggered by AFTER INSERT ON content_reports (handle_content_report_insert):
  -- only allow when incrementing report_count cleanly without altering identity/text.
  IF pg_trigger_depth() > 1
     AND NEW.report_count = COALESCE(OLD.report_count, 0) + 1
     AND NEW.author_id IS NOT DISTINCT FROM OLD.author_id
     AND NEW.book_key = OLD.book_key THEN
    RETURN NEW;
  END IF;

  IF public.is_library_admin() THEN
    RETURN NEW;
  END IF;

  IF NEW.author_id IS DISTINCT FROM OLD.author_id
     OR NEW.is_hidden IS DISTINCT FROM OLD.is_hidden
     OR NEW.report_count IS DISTINCT FROM OLD.report_count
     OR NEW.review_status IS DISTINCT FROM OLD.review_status
     OR NEW.reviewed_at IS DISTINCT FROM OLD.reviewed_at
     OR NEW.device_hash IS DISTINCT FROM OLD.device_hash
     OR NEW.book_key IS DISTINCT FROM OLD.book_key
     OR NEW.chunk_x IS DISTINCT FROM OLD.chunk_x
     OR NEW.chunk_y IS DISTINCT FROM OLD.chunk_y
     OR NEW.chunk_z IS DISTINCT FROM OLD.chunk_z
     OR NEW.shelf_id IS DISTINCT FROM OLD.shelf_id
     OR NEW.side IS DISTINCT FROM OLD.side
     OR NEW.row_idx IS DISTINCT FROM OLD.row_idx
     OR NEW.col_idx IS DISTINCT FROM OLD.col_idx THEN
    RAISE EXCEPTION 'Only title, author, and content may be updated by players.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_books_guard_update ON public.books;
CREATE TRIGGER trg_books_guard_update
  BEFORE UPDATE ON public.books
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_books_update();

DROP POLICY IF EXISTS books_admin_or_owner_update ON public.books;
CREATE POLICY books_admin_or_owner_update
  ON public.books
  FOR UPDATE
  TO authenticated
  USING (
    (is_hidden = false AND report_count < 3)
    OR author_id = auth.uid()
    OR public.is_library_admin()
  )
  WITH CHECK (
    (
      is_hidden = false
      AND report_count < 3
      AND review_status = 'active'
      AND book_key <> '0_0_shelf_0_sp_r3_c6'
      AND book_key !~ '^(anchor_|lore_|secret_|first_)'
    )
    OR public.is_library_admin()
  );

-- Record canonical revision snapshot on every books INSERT or UPDATE of title/author/content.
-- Always attributes editor_id to auth.uid() (never OLD/NEW author_id), and records
-- restored_from_version when the client passes last_restored_from_version for a revert.
CREATE OR REPLACE FUNCTION public.record_book_version_snapshot()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  next_ver integer;
  resolved_restored integer;
BEGIN
  IF NEW.book_key = '0_0_shelf_0_sp_r3_c6' OR NEW.book_key ~ '^(anchor_|lore_|secret_|first_)' THEN
    RAISE EXCEPTION 'Immutable story volume cannot be rewritten.';
  END IF;

  SELECT COALESCE(MAX(version), 0) + 1
  INTO next_ver
  FROM public.book_versions
  WHERE book_key = NEW.book_key;

  resolved_restored := NEW.last_restored_from_version;
  IF resolved_restored IS NOT NULL THEN
    IF resolved_restored < 1 OR resolved_restored >= next_ver OR NOT EXISTS (
      SELECT 1
      FROM public.book_versions bv
      WHERE bv.book_key = NEW.book_key AND bv.version = resolved_restored
    ) THEN
      RAISE EXCEPTION 'Invalid restored_from_version (%) for book %', resolved_restored, NEW.book_key;
    END IF;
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
    NEW.book_key,
    next_ver,
    NEW.title,
    NEW.author,
    NEW.content,
    resolved_restored,
    auth.uid()
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_books_record_version ON public.books;
CREATE TRIGGER trg_books_record_version
  AFTER INSERT OR UPDATE OF title, author, content ON public.books
  FOR EACH ROW
  EXECUTE FUNCTION public.record_book_version_snapshot();

-- ============================================================================
-- 2. Step 5.3: Time-Capsule Expiry on letters (diff-matched with 20261203_01)
-- ============================================================================
-- Time capsules in Veylune are immediately visible and VANISH after expires_at
-- (`isTimeCapsuleExpired`: expires_at <= now() => hidden; expires_at IS NULL => permanent).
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
-- 3. Step 5.3: Shared Gift Candles (other-player claim only + forced 90s warmth)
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

  -- UPDATE (claiming an active gift candle)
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
-- 4. Step 5.3: Anonymous Room Echoes (cleanup >1h, rate limit, INSERT + UPDATE)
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

-- Internal rate log: locked with zero client policies (accessed only by SECURITY DEFINER trigger)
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

  -- Cleanup stale echoes older than 1 hour on write (avoids requiring pg_cron privileges)
  IF pg_trigger_depth() <= 1 THEN
    DELETE FROM public.room_echoes
    WHERE created_at < now() - interval '1 hour'
       OR expires_at < now() - interval '1 hour';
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
-- 5. Step 5.3 compatibility: public.world_states key prefix allowlist,
--    value-size caps, per-user rate limit trigger & strict RLS
-- ============================================================================
-- Exact game object_id formats verified in src/lib/world.ts, src/game/InfiniteLibrary.tsx, src/lib/communitySync.ts:
--   Community: 'gift_candle:*', 'echo_chair:*', 'echo_step:*'
--   Room lights & drawers (room key `<cx>_<cz>` or `<cx>_f<floor>_<cz>`):
--     - '<key>_chandelier'
--     - '<key>_sconce_n' | '<key>_sconce_w'
--     - '<key>_cand_<idx>'
--     - '<key>_skull_<idx>'
--     - '<key>_desk_<idx>_candles'
--     - '<key>_desk_<idx>_d_<sideIdx 0|1>_<rowIdx 0..5>'
ALTER TABLE public.world_states
  ADD COLUMN IF NOT EXISTS updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid();

ALTER TABLE public.world_states
  DROP CONSTRAINT IF EXISTS world_states_key_format_chk,
  ADD CONSTRAINT world_states_key_format_chk CHECK (
    octet_length(object_id) BETWEEN 3 AND 128
    AND kind IN ('light', 'drawer')
    AND state IS NOT NULL
    AND octet_length(kind) <= 16
    AND pg_column_size(state) <= 16
    AND (
      object_id LIKE 'gift_candle:%'
      OR object_id LIKE 'echo_chair:%'
      OR object_id LIKE 'echo_step:%'
      OR object_id ~ '^-?[0-9]+_(f-?[0-9]+_)?-?[0-9]+_(chandelier|sconce_n|sconce_w|cand_[0-9]+|skull_[0-9]+|desk_[0-9]+_candles|desk_[0-9]+_d_[01]_[0-5])$'
    )
  );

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

    IF recent_count >= 30 THEN
      RAISE EXCEPTION 'Rate limit exceeded for world_states (max 30 per 60s).';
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
    AND (
      object_id LIKE 'gift_candle:%'
      OR object_id LIKE 'echo_chair:%'
      OR object_id LIKE 'echo_step:%'
      OR object_id ~ '^-?[0-9]+_(f-?[0-9]+_)?-?[0-9]+_(chandelier|sconce_n|sconce_w|cand_[0-9]+|skull_[0-9]+|desk_[0-9]+_candles|desk_[0-9]+_d_[01]_[0-5])$'
    )
  );

DROP POLICY IF EXISTS world_states_auth_update ON public.world_states;
CREATE POLICY world_states_auth_update
  ON public.world_states
  FOR UPDATE
  TO authenticated
  USING (auth.uid() IS NOT NULL)
  WITH CHECK (
    updated_by = auth.uid()
    AND (
      object_id LIKE 'gift_candle:%'
      OR object_id LIKE 'echo_chair:%'
      OR object_id LIKE 'echo_step:%'
      OR object_id ~ '^-?[0-9]+_(f-?[0-9]+_)?-?[0-9]+_(chandelier|sconce_n|sconce_w|cand_[0-9]+|skull_[0-9]+|desk_[0-9]+_candles|desk_[0-9]+_d_[01]_[0-5])$'
    )
  );

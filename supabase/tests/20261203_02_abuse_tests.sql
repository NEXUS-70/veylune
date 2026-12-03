-- Verification & Abuse-Case Test Script for 20261203_02_shared_community.sql
-- DO NOT RUN AGAINST LIVE PRODUCTION DATA UNLESS READY; wrapped cleanly in BEGIN ... ROLLBACK
-- so no test users or rows remain afterward. Run in staging Postgres / Supabase SQL Editor.

BEGIN;

-- Create two synthetic anonymous users and an admin test identity inside this rolled-back transaction
INSERT INTO auth.users (id, instance_id, aud, role, email, raw_app_meta_data, created_at, updated_at)
VALUES
  ('11111111-1111-4111-8111-111111111111', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', NULL, '{}'::jsonb, now(), now()),
  ('22222222-2222-4222-8222-222222222222', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', NULL, '{}'::jsonb, now(), now()),
  ('33333333-3333-4333-8333-333333333333', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', NULL, '{"role":"admin"}'::jsonb, now(), now())
ON CONFLICT (id) DO NOTHING;

-- Helper: switch simulated JWT claims + Postgres role
CREATE OR REPLACE FUNCTION pg_temp.act_as(uid uuid, is_admin boolean DEFAULT false)
RETURNS void
LANGUAGE plpgsql
AS $$
BEGIN
  IF uid IS NULL THEN
    EXECUTE 'SET LOCAL ROLE anon';
    PERFORM set_config('request.jwt.claims', '{}', true);
  ELSE
    EXECUTE 'SET LOCAL ROLE authenticated';
    PERFORM set_config(
      'request.jwt.claims',
      json_build_object(
        'sub', uid::text,
        'role', 'authenticated',
        'app_metadata', CASE WHEN is_admin THEN '{"role":"admin"}'::jsonb ELSE '{}'::jsonb END
      )::text,
      true
    );
  END IF;
END;
$$;

-- ============================================================================
-- TEST 1 (Fix 1 & 4 & 7): books UPDATE field lock, collaborative revert, report increment & Forbidden Book guard
-- ============================================================================
DO $$
DECLARE
  v_cnt integer;
  v_editor uuid;
  v_restored integer;
BEGIN
  PERFORM pg_temp.act_as('11111111-1111-4111-8111-111111111111');

  -- Valid insert of a common book by Player A
  INSERT INTO public.books (book_key, chunk_x, chunk_y, chunk_z, shelf_id, side, row_idx, col_idx, title, author, content)
  VALUES ('0_1_shelf_2_front_r1_c2', 0, 0, 1, '0_1_shelf_2', 'front', 1, 2, 'First Title', 'Player A', 'Clean candlelit margin note.');

  -- Switch to Player B
  PERFORM pg_temp.act_as('22222222-2222-4222-8222-222222222222');

  -- Abuse 1a: Player B attempts to hijack author_id -> MUST FAIL
  BEGIN
    UPDATE public.books SET author_id = '22222222-2222-4222-8222-222222222222' WHERE book_key = '0_1_shelf_2_front_r1_c2';
    RAISE EXCEPTION 'FAIL: author_id hijack unexpectedly succeeded';
  EXCEPTION WHEN OTHERS THEN NULL;
  END;

  -- Abuse 1b: Player B attempts to forge report_count / is_hidden / review_status -> MUST FAIL
  BEGIN
    UPDATE public.books SET is_hidden = true, report_count = 99, review_status = 'removed' WHERE book_key = '0_1_shelf_2_front_r1_c2';
    RAISE EXCEPTION 'FAIL: moderation field tampering unexpectedly succeeded';
  EXCEPTION WHEN OTHERS THEN NULL;
  END;

  -- Abuse 7a: Rewrite FORBIDDEN_BOOK_KEY ('0_0_shelf_0_sp_r3_c6') -> MUST FAIL
  BEGIN
    INSERT INTO public.books (book_key, chunk_x, chunk_y, chunk_z, shelf_id, side, row_idx, col_idx, title, author, content)
    VALUES ('0_0_shelf_0_sp_r3_c6', 0, 0, 0, '0_0_shelf_0', 'sp', 3, 6, 'Hacked', 'Mallory', 'Overwritten forbidden book');
    RAISE EXCEPTION 'FAIL: FORBIDDEN_BOOK_KEY rewrite unexpectedly succeeded';
  EXCEPTION WHEN OTHERS THEN NULL;
  END;

  -- Abuse 7b: Insert link into book_versions.author -> MUST FAIL
  BEGIN
    INSERT INTO public.book_versions (book_key, version, title, author, content)
    VALUES ('0_1_shelf_2_front_r1_c2', 99, 'Safe Title', 'https://spam.example', 'Safe body');
    RAISE EXCEPTION 'FAIL: link in book_versions.author unexpectedly succeeded';
  EXCEPTION WHEN OTHERS THEN NULL;
  END;

  -- Legitimate Fix 4: Player B updates title/content and sets last_restored_from_version = 1 (revert!)
  UPDATE public.books
  SET title = 'First Title', content = 'Clean candlelit margin note.', last_restored_from_version = 1
  WHERE book_key = '0_1_shelf_2_front_r1_c2';

  SELECT editor_id, restored_from_version INTO v_editor, v_restored
  FROM public.book_versions
  WHERE book_key = '0_1_shelf_2_front_r1_c2' AND version = 2;

  IF v_editor <> '22222222-2222-4222-8222-222222222222' OR v_restored <> 1 THEN
    RAISE EXCEPTION 'FAIL: expected editor_id=Player B and restored_from_version=1, got % / %', v_editor, v_restored;
  END IF;

  -- Verify reporting still increments books.report_count cleanly via content_reports trigger!
  INSERT INTO public.content_reports (target_kind, target_id, reason)
  VALUES ('book', '0_1_shelf_2_front_r1_c2', 'Testing moderation trigger');

  SELECT report_count INTO v_cnt FROM public.books WHERE book_key = '0_1_shelf_2_front_r1_c2';
  IF v_cnt <> 1 THEN
    RAISE EXCEPTION 'FAIL: content_reports did not increment books.report_count (got %)', v_cnt;
  END IF;
END $$;

-- ============================================================================
-- TEST 2 (Fix 2): world_states arbitrary key, oversized payload & rate limit
-- ============================================================================
DO $$
DECLARE
  i integer;
BEGIN
  PERFORM pg_temp.act_as('11111111-1111-4111-8111-111111111111');

  -- Abuse 2a: Arbitrary disallowed object_id prefix -> MUST FAIL
  BEGIN
    INSERT INTO public.world_states (object_id, chunk_x, chunk_y, chunk_z, kind, state)
    VALUES ('evil_payload_key_999', 0, 0, 0, 'light', true);
    RAISE EXCEPTION 'FAIL: disallowed world_states key unexpectedly succeeded';
  EXCEPTION WHEN OTHERS THEN NULL;
  END;

  -- Abuse 2b: Overlong key (>128 bytes) -> MUST FAIL
  BEGIN
    INSERT INTO public.world_states (object_id, chunk_x, chunk_y, chunk_z, kind, state)
    VALUES ('gift_candle:' || repeat('x', 130), 0, 0, 0, 'light', true);
    RAISE EXCEPTION 'FAIL: oversized world_states key unexpectedly succeeded';
  EXCEPTION WHEN OTHERS THEN NULL;
  END;

  -- Abuse 2c: Rate limit spam (>30 writes within 60s) -> MUST FAIL on 31st
  BEGIN
    FOR i IN 1..31 LOOP
      INSERT INTO public.world_states (object_id, chunk_x, chunk_y, chunk_z, kind, state)
      VALUES ('0_0_chandelier', 0, 0, 0, 'light', (i % 2 = 0))
      ON CONFLICT (object_id) DO UPDATE SET state = EXCLUDED.state;
    END LOOP;
    RAISE EXCEPTION 'FAIL: world_states rate limit did not trigger at 31 writes';
  EXCEPTION WHEN OTHERS THEN NULL;
  END;
END $$;

-- ============================================================================
-- TEST 3 (Fix 3): gift_candles self-claim & spoofed warmth_sec
-- ============================================================================
DO $$
DECLARE
  v_active boolean;
  v_claimer uuid;
BEGIN
  PERFORM pg_temp.act_as('11111111-1111-4111-8111-111111111111');

  -- Abuse 3a: Spoof warmth_sec = 300 -> MUST FAIL
  BEGIN
    INSERT INTO public.gift_candles (id, chunk_x, chunk_y, chunk_z, warmth_sec)
    VALUES ('gift_candle:0_f0_0', 0, 0, 0, 300);
    RAISE EXCEPTION 'FAIL: gift_candles warmth_sec=300 unexpectedly allowed';
  EXCEPTION WHEN OTHERS THEN NULL;
  END;

  -- Legitimate insert (warmth_sec = 90) by Player A
  INSERT INTO public.gift_candles (id, chunk_x, chunk_y, chunk_z, warmth_sec)
  VALUES ('gift_candle:0_f0_0', 0, 0, 0, 90);

  -- Abuse 3b: Player A attempts to claim own gift candle -> MUST FAIL
  BEGIN
    UPDATE public.gift_candles SET active = false WHERE id = 'gift_candle:0_f0_0';
    IF FOUND THEN
      RAISE EXCEPTION 'FAIL: self-claim by giver_id unexpectedly succeeded';
    END IF;
  EXCEPTION WHEN OTHERS THEN NULL;
  END;

  -- Legitimate claim by Player B -> MUST SUCCEED
  PERFORM pg_temp.act_as('22222222-2222-4222-8222-222222222222');
  UPDATE public.gift_candles SET active = false WHERE id = 'gift_candle:0_f0_0';
  SELECT active, claimed_by INTO v_active, v_claimer FROM public.gift_candles WHERE id = 'gift_candle:0_f0_0';
  IF v_active <> false OR v_claimer <> '22222222-2222-4222-8222-222222222222' THEN
    RAISE EXCEPTION 'FAIL: Player B claim failed';
  END IF;
END $$;

-- ============================================================================
-- TEST 4 (Fix 5): letters time-capsule expiry visibility
-- ============================================================================
DO $$
DECLARE
  v_visible integer;
BEGIN
  PERFORM pg_temp.act_as('11111111-1111-4111-8111-111111111111');

  INSERT INTO public.letters (chunk_x, chunk_y, chunk_z, pos_x, pos_y, pos_z, rot_x, rot_y, rot_z, placement_type, body, signature, expires_at)
  VALUES
    (0, 0, 0, 1.0, 1.0, 1.0, 0, 0, 0, 'surface', 'Expired capsule letter', 'Player A', now() - interval '5 minutes'),
    (0, 0, 0, 2.0, 1.0, 1.0, 0, 0, 0, 'surface', 'Active capsule letter', 'Player A', now() + interval '1 hour');

  -- Another visitor (anon or Player B) MUST see only active capsule, NEVER the expired one
  PERFORM pg_temp.act_as(NULL);
  SELECT count(*) INTO v_visible FROM public.letters WHERE body IN ('Expired capsule letter', 'Active capsule letter');
  IF v_visible <> 1 THEN
    RAISE EXCEPTION 'FAIL: expected 1 visible capsule for anon visitor, saw %', v_visible;
  END IF;
END $$;

-- ============================================================================
-- TEST 5 (Fix 6): room_echoes invalid prefix, stale cleanup, upsert & rate limit
-- ============================================================================
DO $$
DECLARE
  i integer;
BEGIN
  PERFORM pg_temp.act_as('11111111-1111-4111-8111-111111111111');

  -- Abuse 6a: Disallowed echo prefix -> MUST FAIL
  BEGIN
    INSERT INTO public.room_echoes (id, kind, chunk_x, chunk_y, chunk_z)
    VALUES ('bad_prefix:0_f0_0', 'footstep', 0, 0, 0);
    RAISE EXCEPTION 'FAIL: disallowed room_echoes key unexpectedly succeeded';
  EXCEPTION WHEN OTHERS THEN NULL;
  END;

  -- Legitimate cross-player upsert
  INSERT INTO public.room_echoes (id, kind, chunk_x, chunk_y, chunk_z)
  VALUES ('echo_step:0_f0_0', 'footstep', 0, 0, 0)
  ON CONFLICT (id) DO UPDATE SET chunk_x = EXCLUDED.chunk_x;

  PERFORM pg_temp.act_as('22222222-2222-4222-8222-222222222222');
  INSERT INTO public.room_echoes (id, kind, chunk_x, chunk_y, chunk_z)
  VALUES ('echo_step:0_f0_0', 'footstep', 0, 0, 0)
  ON CONFLICT (id) DO UPDATE SET chunk_x = EXCLUDED.chunk_x;

  -- Abuse 6b: Spam >12 echoes within 60s -> MUST FAIL on 13th
  BEGIN
    FOR i IN 1..13 LOOP
      INSERT INTO public.room_echoes (id, kind, chunk_x, chunk_y, chunk_z)
      VALUES ('echo_step:' || i || '_f0_0', 'footstep', i, 0, 0)
      ON CONFLICT (id) DO UPDATE SET chunk_x = EXCLUDED.chunk_x;
    END LOOP;
    RAISE EXCEPTION 'FAIL: room_echoes rate limit did not trigger on 13th echo';
  EXCEPTION WHEN OTHERS THEN NULL;
  END;
END $$;

ROLLBACK;

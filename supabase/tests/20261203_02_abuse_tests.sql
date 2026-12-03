-- Verification & Abuse-Case Suite for 20261203_02_shared_community.sql
-- Safe on staging or local Postgres (PGlite): runs inside BEGIN ... ROLLBACK.
-- Every attack assertion uses `ok := false; BEGIN <attack>; ok := true; EXCEPTION WHEN OTHERS THEN NULL; END; IF ok THEN RAISE EXCEPTION ...`.

BEGIN;

INSERT INTO auth.users (id, instance_id, aud, role, email, raw_app_meta_data, created_at, updated_at)
VALUES
  ('11111111-1111-4111-8111-111111111111', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', NULL, '{}'::jsonb, now(), now()),
  ('22222222-2222-4222-8222-222222222222', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', NULL, '{}'::jsonb, now(), now()),
  ('33333333-3333-4333-8333-333333333333', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', NULL, '{"role":"admin"}'::jsonb, now(), now()),
  ('44444444-4444-4444-8444-444444444444', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', NULL, '{}'::jsonb, now(), now())
ON CONFLICT (id) DO NOTHING;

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
-- TEST 1 (Fixes 1, 2, 3, 6, 7): save_book_edit, direct books/book_versions locks,
--                              hidden-book unhide abuse, reporting trigger & word filter
-- ============================================================================
DO $$
DECLARE
  ok boolean;
  rows_affected integer;
  v_cnt integer;
  v_hidden boolean;
  v_editor uuid;
  v_restored integer;
  i integer;
BEGIN
  -- Player A edits a common book via save_book_edit (with v1 baseline -> writes v1 + v2)
  PERFORM pg_temp.act_as('11111111-1111-4111-8111-111111111111');
  PERFORM * FROM public.save_book_edit(
    '0_1_shelf_2_front_r1_c2',
    'Player A Title',
    'Player A',
    'Clean candlelit margin note.',
    NULL,
    0, 0, 1, '0_1_shelf_2', 0, 1, 2,
    'Original Folio', 'Anon Clerk', 'Original baseline content.'
  );

  -- Attack 1a: Direct INSERT into book_versions by player MUST FAIL (INSERT policy dropped)
  ok := false;
  BEGIN
    INSERT INTO public.book_versions (book_key, version, title, author, content)
    VALUES ('0_1_shelf_2_front_r1_c2', 99, 'Forged Ver', 'Mallory', 'Forged direct version insert');
    ok := true;
  EXCEPTION WHEN OTHERS THEN NULL;
  END;
  IF ok THEN RAISE EXCEPTION 'FAIL: direct INSERT into book_versions succeeded'; END IF;

  -- Attack 1b: Direct UPDATE on books by author MUST FAIL (no player UPDATE policy)
  ok := false;
  BEGIN
    UPDATE public.books SET author_id = '22222222-2222-4222-8222-222222222222' WHERE book_key = '0_1_shelf_2_front_r1_c2';
    GET DIAGNOSTICS rows_affected = ROW_COUNT;
    IF rows_affected > 0 THEN ok := true; END IF;
  EXCEPTION WHEN OTHERS THEN NULL;
  END;
  IF ok THEN RAISE EXCEPTION 'FAIL: direct UPDATE on books by author succeeded'; END IF;

  -- Switch to Player B
  PERFORM pg_temp.act_as('22222222-2222-4222-8222-222222222222');

  -- Attack 1c: Direct UPDATE on books by non-author MUST FAIL
  ok := false;
  BEGIN
    UPDATE public.books SET title = 'Hijacked Direct' WHERE book_key = '0_1_shelf_2_front_r1_c2';
    GET DIAGNOSTICS rows_affected = ROW_COUNT;
    IF rows_affected > 0 THEN ok := true; END IF;
  EXCEPTION WHEN OTHERS THEN NULL;
  END;
  IF ok THEN RAISE EXCEPTION 'FAIL: direct UPDATE on books by non-author succeeded'; END IF;

  -- Attack 1d: Rewrite FORBIDDEN_BOOK_KEY ('0_0_shelf_0_sp_r3_c6') via save_book_edit MUST FAIL
  ok := false;
  BEGIN
    PERFORM * FROM public.save_book_edit('0_0_shelf_0_sp_r3_c6', 'Hacked', 'Mallory', 'Overwritten forbidden volume', NULL);
    ok := true;
  EXCEPTION WHEN OTHERS THEN NULL;
  END;
  IF ok THEN RAISE EXCEPTION 'FAIL: FORBIDDEN_BOOK_KEY edit unexpectedly succeeded'; END IF;

  -- Attack 1e: Server-side word filter & link blocker in save_book_edit MUST FAIL
  ok := false;
  BEGIN
    PERFORM * FROM public.save_book_edit('0_1_shelf_2_front_r1_c2', 'Safe Title', 'Troll', 'You are a f u c k idiot', NULL);
    ok := true;
  EXCEPTION WHEN OTHERS THEN NULL;
  END;
  IF ok THEN RAISE EXCEPTION 'FAIL: spaced profanity in save_book_edit bypassed server word filter'; END IF;

  ok := false;
  BEGIN
    PERFORM * FROM public.save_book_edit('0_1_shelf_2_front_r1_c2', 'Safe Title', 'https://spam.example', 'Safe body', NULL);
    ok := true;
  EXCEPTION WHEN OTHERS THEN NULL;
  END;
  IF ok THEN RAISE EXCEPTION 'FAIL: URL in author bypassed save_book_edit'; END IF;

  -- Legitimate Fix 4: Player B reverts book back to v1 via save_book_edit -> attributes editor_id = Player B and restored_from_version = 1
  PERFORM * FROM public.save_book_edit('0_1_shelf_2_front_r1_c2', 'Ignored', 'Ignored', 'Ignored', 1);
  SELECT editor_id, restored_from_version INTO v_editor, v_restored
  FROM public.book_versions WHERE book_key = '0_1_shelf_2_front_r1_c2' AND version = 3;
  IF v_editor <> '22222222-2222-4222-8222-222222222222' OR v_restored <> 1 THEN
    RAISE EXCEPTION 'FAIL: revert attribution mismatch (editor=% restored=%)', v_editor, v_restored;
  END IF;

  -- Legitimate reporting triggers (3 unique reporters hide book cleanly!)
  INSERT INTO public.content_reports (target_kind, target_id, reason) VALUES ('book', '0_1_shelf_2_front_r1_c2', 'Report 1');
  PERFORM pg_temp.act_as('33333333-3333-4333-8333-333333333333');
  INSERT INTO public.content_reports (target_kind, target_id, reason) VALUES ('book', '0_1_shelf_2_front_r1_c2', 'Report 2');
  PERFORM pg_temp.act_as('44444444-4444-4444-8444-444444444444');
  INSERT INTO public.content_reports (target_kind, target_id, reason) VALUES ('book', '0_1_shelf_2_front_r1_c2', 'Report 3');

  SELECT report_count, is_hidden INTO v_cnt, v_hidden FROM public.books WHERE book_key = '0_1_shelf_2_front_r1_c2';
  IF v_cnt <> 3 OR v_hidden <> true THEN
    RAISE EXCEPTION 'FAIL: 3 reports did not auto-hide book (count=% hidden=%)', v_cnt, v_hidden;
  END IF;

  -- Attack 1f: Author (Player A) tries to un-hide their hidden book directly AND via save_book_edit MUST FAIL
  PERFORM pg_temp.act_as('11111111-1111-4111-8111-111111111111');
  ok := false;
  BEGIN
    UPDATE public.books SET is_hidden = false, report_count = 0, review_status = 'active' WHERE book_key = '0_1_shelf_2_front_r1_c2';
    GET DIAGNOSTICS rows_affected = ROW_COUNT;
    IF rows_affected > 0 THEN ok := true; END IF;
  EXCEPTION WHEN OTHERS THEN NULL;
  END;
  IF ok THEN RAISE EXCEPTION 'FAIL: author directly un-hid a hidden book'; END IF;

  ok := false;
  BEGIN
    PERFORM * FROM public.save_book_edit('0_1_shelf_2_front_r1_c2', 'Clean Rewrite', 'Player A', 'Trying to clear hidden state', NULL);
    ok := true;
  EXCEPTION WHEN OTHERS THEN NULL;
  END;
  IF ok THEN RAISE EXCEPTION 'FAIL: save_book_edit allowed editing a hidden book'; END IF;

  -- Attack 1g: Rate limit on save_book_edit (>10 edits/min) MUST FAIL on 11th call
  ok := false;
  BEGIN
    FOR i IN 1..11 LOOP
      PERFORM * FROM public.save_book_edit('rate_test_book_' || i, 'Rate Title ' || i, 'Player A', 'Clean body ' || i, NULL);
    END LOOP;
    ok := true;
  EXCEPTION WHEN OTHERS THEN NULL;
  END;
  IF ok THEN RAISE EXCEPTION 'FAIL: save_book_edit rate limit (>10/min) did not trigger'; END IF;
END $$;

-- ============================================================================
-- TEST 2 (Fix 4 & 5): world_states strict room-only prefixes, burst ok (10), spam blocked (>60)
-- ============================================================================
DO $$
DECLARE
  ok boolean;
  i integer;
BEGIN
  PERFORM pg_temp.act_as('11111111-1111-4111-8111-111111111111');

  -- Attack 2a: Writing gift_candle or echo_ into world_states MUST NOW FAIL (dedicated tables only)
  ok := false;
  BEGIN
    INSERT INTO public.world_states (object_id, chunk_x, chunk_y, chunk_z, kind, state)
    VALUES ('gift_candle:0_f0_0', 0, 0, 0, 'light', true);
    ok := true;
  EXCEPTION WHEN OTHERS THEN NULL;
  END;
  IF ok THEN RAISE EXCEPTION 'FAIL: gift_candle key allowed in world_states'; END IF;

  ok := false;
  BEGIN
    INSERT INTO public.world_states (object_id, chunk_x, chunk_y, chunk_z, kind, state)
    VALUES ('evil_payload_key', 0, 0, 0, 'light', true);
    ok := true;
  EXCEPTION WHEN OTHERS THEN NULL;
  END;
  IF ok THEN RAISE EXCEPTION 'FAIL: arbitrary key allowed in world_states'; END IF;

  -- Legitimate burst: snuff all 7 lights in a Grand Nave room + relight 3 sconces (10 total) MUST SUCCEED
  FOREACH i IN ARRAY ARRAY[1,2] LOOP
    INSERT INTO public.world_states (object_id, chunk_x, chunk_y, chunk_z, kind, state)
    VALUES ('0_0_cand_' || i, 0, 0, 0, 'light', true)
    ON CONFLICT (object_id) DO UPDATE SET state = EXCLUDED.state;
  END LOOP;
  INSERT INTO public.world_states (object_id, chunk_x, chunk_y, chunk_z, kind, state) VALUES
    ('0_0_chandelier', 0, 0, 0, 'light', true),
    ('0_0_sconce_n', 0, 0, 0, 'light', true),
    ('0_0_sconce_w', 0, 0, 0, 'light', true),
    ('0_0_desk_0_candles', 0, 0, 0, 'light', true),
    ('0_0_skull_0', 0, 0, 0, 'light', true),
    ('0_0_desk_0_d_0_0', 0, 0, 0, 'drawer', true)
  ON CONFLICT (object_id) DO UPDATE SET state = EXCLUDED.state;

  -- Attack 2b: >60 writes within 60s MUST FAIL
  ok := false;
  BEGIN
    FOR i IN 1..55 LOOP
      INSERT INTO public.world_states (object_id, chunk_x, chunk_y, chunk_z, kind, state)
      VALUES ('0_0_chandelier', 0, 0, 0, 'light', (i % 2 = 0))
      ON CONFLICT (object_id) DO UPDATE SET state = EXCLUDED.state;
    END LOOP;
    ok := true;
  EXCEPTION WHEN OTHERS THEN NULL;
  END;
  IF ok THEN RAISE EXCEPTION 'FAIL: world_states rate limit (>60/min) did not trigger'; END IF;
END $$;

-- ============================================================================
-- TEST 3 (Fix 3): gift_candles forced warmth_sec = 90 & no self-claim
-- ============================================================================
DO $$
DECLARE
  ok boolean;
  rows_affected integer;
  v_active boolean;
  v_claimer uuid;
BEGIN
  PERFORM pg_temp.act_as('11111111-1111-4111-8111-111111111111');

  -- Attack 3a: warmth_sec = 300 MUST FAIL
  ok := false;
  BEGIN
    INSERT INTO public.gift_candles (id, chunk_x, chunk_y, chunk_z, warmth_sec)
    VALUES ('gift_candle:0_f0_0', 0, 0, 0, 300);
    ok := true;
  EXCEPTION WHEN OTHERS THEN NULL;
  END;
  IF ok THEN RAISE EXCEPTION 'FAIL: gift_candles warmth_sec=300 allowed'; END IF;

  INSERT INTO public.gift_candles (id, chunk_x, chunk_y, chunk_z, warmth_sec)
  VALUES ('gift_candle:0_f0_0', 0, 0, 0, 90);

  -- Attack 3b: Giver claims own candle MUST FAIL
  ok := false;
  BEGIN
    UPDATE public.gift_candles SET active = false WHERE id = 'gift_candle:0_f0_0';
    GET DIAGNOSTICS rows_affected = ROW_COUNT;
    IF rows_affected > 0 THEN ok := true; END IF;
  EXCEPTION WHEN OTHERS THEN NULL;
  END;
  IF ok THEN RAISE EXCEPTION 'FAIL: self-claim by giver_id succeeded'; END IF;

  -- Legitimate claim by Player B
  PERFORM pg_temp.act_as('22222222-2222-4222-8222-222222222222');
  UPDATE public.gift_candles SET active = false WHERE id = 'gift_candle:0_f0_0';
  SELECT active, claimed_by INTO v_active, v_claimer FROM public.gift_candles WHERE id = 'gift_candle:0_f0_0';
  IF v_active <> false OR v_claimer <> '22222222-2222-4222-8222-222222222222' THEN
    RAISE EXCEPTION 'FAIL: Player B claim failed';
  END IF;
END $$;

-- ============================================================================
-- TEST 4 (Fixes 5 & 6): letters server word filter + time-capsule expiry
-- ============================================================================
DO $$
DECLARE
  ok boolean;
  v_visible integer;
BEGIN
  PERFORM pg_temp.act_as('11111111-1111-4111-8111-111111111111');

  -- Attack 4a: Server word filter on letters MUST FAIL
  ok := false;
  BEGIN
    INSERT INTO public.letters (chunk_x, chunk_y, chunk_z, pos_x, pos_y, pos_z, rot_x, rot_y, rot_z, placement_type, body, signature)
    VALUES (0, 0, 0, 1, 1, 1, 0, 0, 0, 'surface', 'you b17ch get lost', 'Troll');
    ok := true;
  EXCEPTION WHEN OTHERS THEN NULL;
  END;
  IF ok THEN RAISE EXCEPTION 'FAIL: leetspeak slur in letters bypassed server trigger'; END IF;

  -- Insert active and already-expired time capsule
  INSERT INTO public.letters (chunk_x, chunk_y, chunk_z, pos_x, pos_y, pos_z, rot_x, rot_y, rot_z, placement_type, body, signature, expires_at)
  VALUES
    (0, 0, 0, 1, 1, 1, 0, 0, 0, 'surface', 'Expired capsule letter', 'Player A', now() - interval '5 minutes'),
    (0, 0, 0, 2, 1, 1, 0, 0, 0, 'surface', 'Active capsule letter', 'Player A', now() + interval '1 hour');

  PERFORM pg_temp.act_as(NULL);
  SELECT count(*) INTO v_visible FROM public.letters WHERE body IN ('Expired capsule letter', 'Active capsule letter');
  IF v_visible <> 1 THEN
    RAISE EXCEPTION 'FAIL: expected 1 visible capsule for anon, saw %', v_visible;
  END IF;
END $$;

-- ============================================================================
-- TEST 5 (Fix 6): room_echoes prefix, upsert, >1h cleanup, and 12/min rate limit
-- ============================================================================
DO $$
DECLARE
  ok boolean;
  i integer;
BEGIN
  PERFORM pg_temp.act_as('11111111-1111-4111-8111-111111111111');

  -- Attack 5a: Invalid prefix MUST FAIL
  ok := false;
  BEGIN
    INSERT INTO public.room_echoes (id, kind, chunk_x, chunk_y, chunk_z)
    VALUES ('bad_prefix:0_f0_0', 'footstep', 0, 0, 0);
    ok := true;
  EXCEPTION WHEN OTHERS THEN NULL;
  END;
  IF ok THEN RAISE EXCEPTION 'FAIL: invalid room_echoes prefix allowed'; END IF;

  -- Shared upsert across Player A and Player B MUST SUCCEED
  INSERT INTO public.room_echoes (id, kind, chunk_x, chunk_y, chunk_z)
  VALUES ('echo_step:0_f0_0', 'footstep', 0, 0, 0)
  ON CONFLICT (id) DO UPDATE SET chunk_x = EXCLUDED.chunk_x;

  PERFORM pg_temp.act_as('22222222-2222-4222-8222-222222222222');
  INSERT INTO public.room_echoes (id, kind, chunk_x, chunk_y, chunk_z)
  VALUES ('echo_step:0_f0_0', 'footstep', 0, 0, 0)
  ON CONFLICT (id) DO UPDATE SET chunk_x = EXCLUDED.chunk_x;

  -- Attack 5b: >12 echoes/min MUST FAIL on 13th
  ok := false;
  BEGIN
    FOR i IN 1..13 LOOP
      INSERT INTO public.room_echoes (id, kind, chunk_x, chunk_y, chunk_z)
      VALUES ('echo_step:' || i || '_f0_0', 'footstep', i, 0, 0)
      ON CONFLICT (id) DO UPDATE SET chunk_x = EXCLUDED.chunk_x;
    END LOOP;
    ok := true;
  EXCEPTION WHEN OTHERS THEN NULL;
  END;
  IF ok THEN RAISE EXCEPTION 'FAIL: room_echoes rate limit (>12/min) did not trigger'; END IF;
END $$;

ROLLBACK;

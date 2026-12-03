import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { PGlite } = require('C:\\Users\\Rayeed Ashrafee\\AppData\\Local\\Temp\\pglite_runner\\node_modules\\@electric-sql\\pglite');

const db = new PGlite();

await db.exec(`
  CREATE SCHEMA IF NOT EXISTS auth;
  DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon; END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated; END IF;
  END $$;
  GRANT USAGE ON SCHEMA public TO anon, authenticated;
  GRANT USAGE ON SCHEMA auth TO anon, authenticated;

  CREATE TABLE IF NOT EXISTS auth.users (
    id uuid PRIMARY KEY,
    instance_id uuid,
    aud text,
    role text,
    email text,
    raw_app_meta_data jsonb DEFAULT '{}'::jsonb,
    created_at timestamptz DEFAULT now(),
    updated_at timestamptz DEFAULT now()
  );

  CREATE OR REPLACE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$
    SELECT COALESCE(NULLIF(current_setting('request.jwt.claims', true), ''), '{}')::jsonb;
  $$;
  CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
    SELECT NULLIF(auth.jwt() ->> 'sub', '')::uuid;
  $$;

  CREATE TABLE IF NOT EXISTS public.letters (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    chunk_x integer NOT NULL,
    chunk_z integer NOT NULL,
    pos_x double precision NOT NULL,
    pos_y double precision NOT NULL,
    pos_z double precision NOT NULL,
    rot_x double precision NOT NULL,
    rot_y double precision NOT NULL,
    rot_z double precision NOT NULL,
    placement_type text NOT NULL,
    body text NOT NULL,
    signature text,
    created_at timestamptz NOT NULL DEFAULT now()
  );

  CREATE TABLE IF NOT EXISTS public.books (
    book_key text PRIMARY KEY,
    chunk_x integer NOT NULL,
    chunk_z integer NOT NULL,
    shelf_id text NOT NULL,
    side integer NOT NULL,
    row_idx integer NOT NULL,
    col_idx integer NOT NULL,
    title text NOT NULL,
    author text,
    content text NOT NULL,
    updated_at timestamptz DEFAULT now()
  );

  CREATE TABLE IF NOT EXISTS public.world_states (
    object_id text PRIMARY KEY,
    chunk_x integer NOT NULL,
    chunk_z integer NOT NULL,
    kind text NOT NULL,
    state boolean NOT NULL,
    updated_at timestamptz DEFAULT now()
  );
`);

for (const file of [
  'supabase/migrations/20261202_01_player_progress.sql',
  'supabase/migrations/20261202_02_floor_coordinates.sql',
  'supabase/migrations/20261203_01_moderation.sql',
  'supabase/migrations/20261203_02_shared_community.sql',
]) {
  const sql = fs.readFileSync(file, 'utf8');
  await db.exec(sql);
  console.log('MIGRATION_APPLIED_OK:', file);
}

await db.exec(`
  GRANT SELECT ON ALL TABLES IN SCHEMA public TO anon, authenticated;
  GRANT INSERT, UPDATE, DELETE ON public.letters, public.books, public.world_states, public.content_reports, public.gift_candles, public.room_echoes, public.player_progress TO authenticated;
  GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;
`);

const testSql = fs.readFileSync('supabase/tests/20261203_02_abuse_tests.sql', 'utf8');
await db.exec(testSql);
console.log('PGLITE_ALL_ABUSE_TESTS_PASSED');

await db.exec(`
  SET LOCAL ROLE postgres;
  INSERT INTO auth.users (id) VALUES ('55555555-5555-4555-8555-555555555555') ON CONFLICT DO NOTHING;
  INSERT INTO public.room_echoes (id, kind, chunk_x, chunk_y, chunk_z, created_at, expires_at)
  VALUES ('echo_step:old_99_f0_0', 'footstep', 99, 0, 0, now() - interval '65 minutes', now() - interval '35 minutes');
  SET LOCAL ROLE authenticated;
  SELECT set_config('request.jwt.claims', '{"sub":"55555555-5555-4555-8555-555555555555","role":"authenticated"}', true);
  INSERT INTO public.room_echoes (id, kind, chunk_x, chunk_y, chunk_z)
  VALUES ('echo_step:fresh_99_f0_0', 'footstep', 99, 0, 0);
`);
const res = await db.query("SELECT id FROM public.room_echoes WHERE id IN ('echo_step:old_99_f0_0', 'echo_step:fresh_99_f0_0')");
console.log('ECHO_CLEANUP_REMAINING_ROWS:', res.rows);
if (res.rows.length !== 1 || res.rows[0].id !== 'echo_step:fresh_99_f0_0') {
  throw new Error('Stale >1h room_echo was NOT cleaned up on insert!');
}
console.log('ECHO_CLEANUP_VERIFIED_OK');

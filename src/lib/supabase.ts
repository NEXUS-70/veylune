import { createClient } from '@supabase/supabase-js';
import type { LetterMeta } from './letterSchema';
import { getChunkCoords } from './world';

const env = (import.meta as { env?: Record<string, string | undefined> }).env;
const supabaseUrl = env?.VITE_SUPABASE_URL || '';
const supabaseAnonKey = env?.VITE_SUPABASE_ANON_KEY || '';

export const isSupabaseConfigured = Boolean(
  supabaseUrl && supabaseAnonKey && !supabaseUrl.includes('placeholder')
);

export const supabase = createClient(
  supabaseUrl || 'https://placeholder.supabase.co',
  supabaseAnonKey || 'placeholder-anon-key'
);

export interface Letter {
  id: string;
  chunk_x: number;
  chunk_y: number;
  chunk_z: number;
  pos_x: number;
  pos_y: number;
  pos_z: number;
  rot_x: number;
  rot_y: number;
  rot_z: number;
  placement_type: 'surface' | 'floating';
  body: string;
  signature: string | null;
  created_at: string;
  expires_at: string | null;
  meta?: LetterMeta;
}

export interface NewLetterInput {
  position: [number, number, number];
  rotation: [number, number, number];
  placementType: 'surface' | 'floating';
  body: string;
  signature?: string;
}

export interface WorldStateRecord {
  object_id: string;
  chunk_x: number;
  chunk_y?: number;
  chunk_z: number;
  kind: 'light' | 'drawer';
  state: boolean;
  updated_at?: string;
}

export interface BookRecord {
  book_key: string;
  chunk_x: number;
  chunk_y?: number;
  chunk_z: number;
  shelf_id: string;
  side: number;
  row_idx: number;
  col_idx: number;
  title: string;
  author: string | null;
  content: string;
  updated_at?: string;
}

export async function fetchLettersNearChunk(
  cx: number,
  cz: number,
  radius = 1,
  floor = 0
): Promise<Letter[]> {
  if (!isSupabaseConfigured) return [];
  const { data, error } = await supabase
    .from('letters')
    .select('*')
    .gte('chunk_x', cx - radius)
    .lte('chunk_x', cx + radius)
    .gte('chunk_y', floor - 1)
    .lte('chunk_y', floor + 1)
    .gte('chunk_z', cz - radius)
    .lte('chunk_z', cz + radius);

  if (error) {
    console.error('Failed to load letters:', error.message);
    return [];
  }
  return data ?? [];
}

export async function saveLetter(
  input: NewLetterInput
): Promise<{ letter: Letter | null; error: string | null }> {
  if (!isSupabaseConfigured) {
    return { letter: null, error: 'Missing Supabase .env configuration.' };
  }

  const [pos_x, pos_y, pos_z] = input.position;
  const [rot_x, rot_y, rot_z] = input.rotation;
  const { cx, cy, cz } = getChunkCoords(pos_x, pos_y, pos_z);

  const { data, error } = await supabase
    .from('letters')
    .insert({
      chunk_x: cx,
      chunk_y: cy,
      chunk_z: cz,
      pos_x,
      pos_y,
      pos_z,
      rot_x,
      rot_y,
      rot_z,
      placement_type: input.placementType,
      body: input.body.trim(),
      signature: input.signature?.trim() || null,
    })
    .select()
    .single();

  if (error) {
    return { letter: null, error: `${error.message} (${error.code || 'check RLS'})` };
  }
  return { letter: data, error: null };
}

export async function fetchWorldStatesNearChunk(
  cx: number,
  cz: number,
  radius = 1
): Promise<WorldStateRecord[]> {
  if (!isSupabaseConfigured) return [];
  const { data, error } = await supabase
    .from('world_states')
    .select('*')
    .gte('chunk_x', cx - radius)
    .lte('chunk_x', cx + radius)
    .gte('chunk_z', cz - radius)
    .lte('chunk_z', cz + radius);

  if (error) {
    console.error('Failed to load world states:', error.message);
    return [];
  }
  return (data as WorldStateRecord[]) ?? [];
}

export async function upsertWorldState(record: WorldStateRecord): Promise<void> {
  if (!isSupabaseConfigured) return;
  const { error } = await supabase.from('world_states').upsert(
    {
      object_id: record.object_id,
      chunk_x: record.chunk_x,
      chunk_z: record.chunk_z,
      kind: record.kind,
      state: record.state,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'object_id' }
  );
  if (error) console.error('Failed to save world state:', error.message);
}

export async function fetchBooksNearChunk(cx: number, cz: number, radius = 1): Promise<BookRecord[]> {
  if (!isSupabaseConfigured) return [];
  const { data, error } = await supabase
    .from('books')
    .select('*')
    .gte('chunk_x', cx - radius)
    .lte('chunk_x', cx + radius)
    .gte('chunk_z', cz - radius)
    .lte('chunk_z', cz + radius);

  if (error) {
    console.error('Failed to load books:', error.message);
    return [];
  }
  return (data as BookRecord[]) ?? [];
}

export async function saveBookEdit(
  record: BookRecord
): Promise<{ book: BookRecord | null; error: string | null }> {
  if (!isSupabaseConfigured) {
    return { book: null, error: 'Missing Supabase .env configuration.' };
  }

  const { data, error } = await supabase
    .from('books')
    .upsert(
      {
        book_key: record.book_key,
        chunk_x: record.chunk_x,
        chunk_z: record.chunk_z,
        shelf_id: record.shelf_id,
        side: record.side,
        row_idx: record.row_idx,
        col_idx: record.col_idx,
        title: record.title.trim(),
        author: record.author?.trim() || null,
        content: record.content.trim(),
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'book_key' }
    )
    .select()
    .single();

  if (error) {
    return { book: null, error: `${error.message} (${error.code || 'check books table'})` };
  }
  return { book: data as BookRecord, error: null };
}
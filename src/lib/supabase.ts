import { createClient } from '@supabase/supabase-js';
import { assertMutableStoryTarget } from './bookHistory';
import { isTimeCapsuleExpired } from './communitySync';
import type { LetterMeta } from './letterSchema';
import {
  checkAndRecordSubmissionRate,
  getOrCreateAnonymousDeviceId,
  loadLocalReports,
  recordLocalReport,
  setLocalModerationVisibility,
  shouldHideModeratedContent,
  validateBookSubmission,
  validateLetterSubmission,
} from './moderation';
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
  report_count?: number;
  is_hidden?: boolean;
  review_status?: string;
  meta?: LetterMeta;
}

export interface NewLetterInput {
  position: [number, number, number];
  rotation: [number, number, number];
  placementType: 'surface' | 'floating';
  body: string;
  signature?: string;
  expiresAt?: string | null;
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
  report_count?: number;
  is_hidden?: boolean;
  review_status?: string;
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
  const localHidden = new Set(loadLocalReports().hiddenIds);
  return ((data ?? []) as Letter[]).filter(
    (l) =>
      !localHidden.has(l.id) &&
      !shouldHideModeratedContent(l.report_count ?? 0, l.is_hidden) &&
      !isTimeCapsuleExpired(l.expires_at)
  );
}

export async function saveLetter(
  input: NewLetterInput
): Promise<{ letter: Letter | null; error: string | null }> {
  const modCheck = validateLetterSubmission({ body: input.body, signature: input.signature });
  if (!modCheck.ok) {
    return { letter: null, error: modCheck.reason || 'Blocked by moderation.' };
  }

  let accountId: string | null = null;
  if (isSupabaseConfigured) {
    const authRes = await supabase.auth.getUser().catch(() => ({ data: { user: null } }));
    accountId = authRes.data.user?.id ?? null;
  }
  const rateCheck = checkAndRecordSubmissionRate({ accountId });
  if (!rateCheck.ok) {
    return { letter: null, error: rateCheck.reason || 'Rate limit reached.' };
  }

  if (!isSupabaseConfigured) {
    return { letter: null, error: 'Missing Supabase .env configuration.' };
  }

  const [pos_x, pos_y, pos_z] = input.position;
  const [rot_x, rot_y, rot_z] = input.rotation;
  const { cx, cy, cz } = getChunkCoords(pos_x, pos_y, pos_z);
  const deviceId = getOrCreateAnonymousDeviceId();

  let { data, error } = await supabase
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
      expires_at: input.expiresAt ?? null,
      device_hash: deviceId,
    })
    .select()
    .single();

  if (error && /device_hash/i.test(error.message)) {
    const fallback = await supabase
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
        expires_at: input.expiresAt ?? null,
      })
      .select()
      .single();
    data = fallback.data;
    error = fallback.error;
  }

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
  const immutableGuard = assertMutableStoryTarget(record.book_key);
  if (!immutableGuard.ok) {
    return { book: null, error: immutableGuard.error || 'Book is immutable.' };
  }
  const modCheck = validateBookSubmission({
    title: record.title,
    author: record.author,
    content: record.content,
  });
  if (!modCheck.ok) {
    return { book: null, error: modCheck.reason || 'Blocked by moderation.' };
  }

  let accountId: string | null = null;
  if (isSupabaseConfigured) {
    const authRes = await supabase.auth.getUser().catch(() => ({ data: { user: null } }));
    accountId = authRes.data.user?.id ?? null;
  }
  const rateCheck = checkAndRecordSubmissionRate({ accountId });
  if (!rateCheck.ok) {
    return { book: null, error: rateCheck.reason || 'Rate limit reached.' };
  }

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

export interface ModerationQueueItem {
  targetKind: 'letter' | 'book';
  targetId: string;
  excerpt: string;
  signatureOrAuthor: string;
  reportCount: number;
  isHidden: boolean;
  reviewStatus: string;
  reasons: string[];
}

export async function reportLibraryContent(params: {
  targetKind: 'letter' | 'book';
  targetId: string;
  reason: string;
}): Promise<{ ok: boolean; autoHidden: boolean; reportCount: number; error: string | null }> {
  const immutableGuard = assertMutableStoryTarget(params.targetId);
  if (!immutableGuard.ok) {
    return {
      ok: false,
      autoHidden: false,
      reportCount: 0,
      error: immutableGuard.error || 'Story anchors are immutable.',
    };
  }
  const local = recordLocalReport(params.targetId, params.reason);
  const localCount = local.state.counts[params.targetId] ?? 1;

  if (!isSupabaseConfigured || params.targetId.startsWith('local_')) {
    return { ok: true, autoHidden: local.autoHidden, reportCount: localCount, error: null };
  }

  const deviceId = getOrCreateAnonymousDeviceId();
  const { error } = await supabase.from('content_reports').insert({
    target_kind: params.targetKind,
    target_id: params.targetId,
    reporter_device: deviceId,
    reason: params.reason.trim().slice(0, 240),
  });

  if (error) {
    return {
      ok: !local.alreadyReported,
      autoHidden: local.autoHidden,
      reportCount: localCount,
      error: local.alreadyReported ? 'Already reported from this session.' : error.message,
    };
  }

  return { ok: true, autoHidden: local.autoHidden, reportCount: localCount, error: null };
}

export async function fetchFlaggedModerationItems(
  loadedLetters: Letter[] = []
): Promise<ModerationQueueItem[]> {
  const local = loadLocalReports();
  const byId = new Map<string, ModerationQueueItem>();

  for (const id of Object.keys(local.counts)) {
    const count = local.counts[id] ?? 0;
    const isHidden = local.hiddenIds.includes(id);
    if (count === 0 && !isHidden) continue;
    const match = loadedLetters.find((l) => l.id === id);
    byId.set(id, {
      targetKind: 'letter',
      targetId: id,
      excerpt: match ? match.body.slice(0, 120) : '(Reported inscription)',
      signatureOrAuthor: match?.signature || 'Anonymous',
      reportCount: count,
      isHidden,
      reviewStatus: isHidden ? 'pending_review' : 'active',
      reasons: local.reasons[id] ?? [],
    });
  }

  if (isSupabaseConfigured) {
    const { data } = await supabase
      .from('letters')
      .select('id, body, signature, report_count, is_hidden, review_status')
      .or('report_count.gt.0,is_hidden.eq.true')
      .order('report_count', { ascending: false })
      .limit(50);

    if (Array.isArray(data)) {
      for (const row of data as Array<{
        id: string;
        body: string;
        signature: string | null;
        report_count?: number;
        is_hidden?: boolean;
        review_status?: string;
      }>) {
        const count = row.report_count ?? 0;
        const hidden = shouldHideModeratedContent(count, row.is_hidden);
        byId.set(row.id, {
          targetKind: 'letter',
          targetId: row.id,
          excerpt: row.body.slice(0, 120),
          signatureOrAuthor: row.signature || 'Anonymous',
          reportCount: Math.max(count, byId.get(row.id)?.reportCount ?? 0),
          isHidden: hidden,
          reviewStatus: row.review_status || (hidden ? 'pending_review' : 'active'),
          reasons: byId.get(row.id)?.reasons ?? [],
        });
      }
    }
  }

  return Array.from(byId.values()).sort((a, b) => b.reportCount - a.reportCount);
}

export async function reviewFlaggedContent(params: {
  targetKind: 'letter' | 'book';
  targetId: string;
  decision: 'approve' | 'remove';
}): Promise<{ ok: boolean; error: string | null }> {
  if (params.decision === 'remove') {
    const immutableGuard = assertMutableStoryTarget(params.targetId);
    if (!immutableGuard.ok) {
      return { ok: false, error: immutableGuard.error || 'Story anchors cannot be removed.' };
    }
  }
  const hidden = params.decision === 'remove';
  setLocalModerationVisibility(params.targetId, hidden);

  if (!isSupabaseConfigured || params.targetId.startsWith('local_')) {
    return { ok: true, error: null };
  }

  const table = params.targetKind === 'letter' ? 'letters' : 'books';
  const idCol = params.targetKind === 'letter' ? 'id' : 'book_key';
  const { error } = await supabase
    .from(table)
    .update({
      is_hidden: hidden,
      report_count: hidden ? undefined : 0,
      review_status: hidden ? 'removed' : 'approved',
      reviewed_at: new Date().toISOString(),
    })
    .eq(idCol, params.targetId);

  if (error) {
    return { ok: false, error: `${error.message} (Admin JWT required server-side)` };
  }
  return { ok: true, error: null };
}
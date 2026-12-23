import type { SupabaseClient } from '@supabase/supabase-js';
import type { CloudLibrary, SketchMeta, StoredSketch } from '../library';

interface SketchRow {
  id: string;
  tool: string;
  name: string;
  summary: string | null;
  updated_at: string;
  data?: unknown;
}

/** Marks a deleted sketch: the row stays (without content) so that other devices hear about it. */
const DELETED = '#deleted';
const UNIQUE_VIOLATION = '23505';

const iso = (t: number) => new Date(t).toISOString();

const metaOf = (r: SketchRow): SketchMeta => ({
  id: r.id,
  tool: r.tool,
  name: r.name,
  updatedAt: Date.parse(r.updated_at),
  ...(r.summary === DELETED ? { deleted: true as const } : r.summary ? { summary: r.summary } : {}),
});

/** The signed-in user's rows of the `sketches` table (row-level security keeps them private). */
export function cloudLibrary(client: () => Promise<SupabaseClient>): CloudLibrary {
  const table = async () => (await client()).from('sketches');
  return {
    async list(tool) {
      const { data, error } = await (await table()).select('id, tool, name, summary, updated_at').eq('tool', tool);
      if (error) throw error;
      return (data as SketchRow[]).map(metaOf);
    },
    async load(id) {
      const { data, error } = await (await table()).select('*').eq('id', id).maybeSingle();
      if (error) throw error;
      return data ? ({ ...metaOf(data as SketchRow), data: (data as SketchRow).data } satisfies StoredSketch) : null;
    },
    async put(s, expected) {
      const row = {
        id: s.id,
        tool: s.tool,
        name: s.deleted ? '' : s.name,
        summary: s.deleted ? DELETED : (s.summary ?? null),
        data: s.deleted ? {} : s.data,
        updated_at: iso(s.updatedAt),
      };
      if (expected == null) {
        const { error } = await (await table()).insert(row);
        if (error && error.code !== UNIQUE_VIOLATION) throw error;
        return !error;
      }
      // only if nobody changed it since we last looked
      const { data, error } = await (await table()).update(row).eq('id', s.id).eq('updated_at', iso(expected)).select('id');
      if (error) throw error;
      return (data?.length ?? 0) > 0;
    },
  };
}

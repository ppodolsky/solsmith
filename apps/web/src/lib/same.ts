/**
 * Whether two plain JSON values say the same thing. Key order doesn't matter (Postgres `jsonb`
 * reorders keys) and an undefined property equals a missing one (JSON drops it).
 */
export function sameJson(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) || Array.isArray(b))
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => sameJson(v, b[i]));
  const [p, q] = [a as Record<string, unknown>, b as Record<string, unknown>];
  return [...new Set([...Object.keys(p), ...Object.keys(q)])].every((k) => sameJson(p[k], q[k]));
}

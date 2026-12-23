import { isPileMaterial, isWood, type Material } from '@buildkit/framing';

/** Headings materials are listed under. */
const GROUPS = ['stick', 'metal', 'pile', 'sheet', 'plate', 'cover', 'roll', 'slab', 'block', 'bulk', 'unit'] as const;
export type MaterialGroup = (typeof GROUPS)[number];

export const groupOf = (m: Material): MaterialGroup => {
  if (isPileMaterial(m)) return 'pile';
  if (m.kind === 'sheet') return isWood(m) ? 'sheet' : 'plate';
  if (m.kind === 'stick') return isWood(m) ? 'stick' : 'metal';
  return m.kind;
};

/** Materials under their headings, in order; empty ones left out. */
export const grouped = (list: readonly Material[]): { group: MaterialGroup; materials: Material[] }[] =>
  GROUPS.map((group) => ({ group, materials: list.filter((m) => groupOf(m) === group) })).filter((g) => g.materials.length);

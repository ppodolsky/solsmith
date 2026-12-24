import { asBought, protectionOf, type FramingModel, type Protection } from '@buildkit/framing';
import { findIn } from '@/project/store';

/** Keeps the last answer for as long as the parts of the model it is made of stay the same. */
export function lastOf<T>(parts: (m: FramingModel) => readonly unknown[], work: (m: FramingModel) => T): (m: FramingModel) => T {
  let last: { readonly parts: readonly unknown[]; readonly value: T } | null = null;
  return (m) => {
    const now = parts(m);
    if (!last || last.parts.length !== now.length || last.parts.some((p, i) => p !== now[i])) last = { parts: now, value: work(m) };
    return last.value;
  };
}

/** Where the wood of a project stands and what it gets. */
export const protectionFor = lastOf(
  (m) => [m.items, m.groups, m.protect, m.site?.code, m.heat, m.land, m.preset, m.customMaterials],
  (m): Protection => protectionOf(m, findIn(m)),
);
/** The project as its wood is bought. */
export const boughtOf = lastOf(
  (m) => [protectionFor(m)],
  (m) => asBought(m, findIn(m), protectionFor(m)),
);

import type { FramingModel, Item } from '../model/model';
import type { Localized, Material } from '../materials/materials';
import type { Protection } from './report';
import { gradeOf, type BaseId } from './needs';

/**
 * Wood that is bought as it has to be: treated under pressure, of a durable species, or modified by
 * heat. At the yard that is another thing than the plain stick of its size, so it is counted, cut and
 * priced by itself.
 */
const YARD = {
  pressure: { en: 'pressure-treated', ru: 'пропитка под давлением' },
  durable: { en: 'durable species', ru: 'стойкая порода (лиственница)' },
  modified: { en: 'thermally modified', ru: 'термообработка' },
} as const satisfies Partial<Record<BaseId, { en: string; ru: string }>>;
const isBought = (base: BaseId): base is keyof typeof YARD => base in YARD;

/** How a piece is asked for at the yard besides its size; null for plain wood. */
export function yardOf(p: Protection, id: string): Localized | null {
  const g = p.pieces.get(id);
  if (!p.on || !g || !isBought(g.base)) return null;
  const { en, ru } = YARD[g.base];
  if (g.base !== 'pressure') return { en, ru };
  const grade = gradeOf(p.code, g.place.use);
  return { en: `${en}, ${grade.en}`, ru: `${ru}, ${grade.ru}` };
}

type Find = (id: string) => Material | undefined;
/** The model as its wood is bought, and how to look its materials up; the same one when nothing is special. */
export function asBought(model: FramingModel, find: Find, p: Protection): { readonly model: FramingModel; readonly find: Find } {
  if (!p.on) return { model, find };
  const made = new Map<string, Material>();
  const items = model.items.map((i): Item => {
    const yard = yardOf(p, i.id);
    const mat = i.kind === 'member' || i.kind === 'panel' ? find(i.material) : undefined;
    if (!yard || !mat) return i;
    const { base, place } = p.pieces.get(i.id)!;
    // decking is sold as what it is
    if (mat.kind === 'stick' && mat.deck?.lasts === base) return i;
    const id = `${mat.id}+${base}${base === 'pressure' ? `-${place.use}` : ''}`;
    made.set(id, { ...mat, id, label: { en: `${mat.label.en}, ${yard.en},`, ru: `${mat.label.ru}, ${yard.ru},` } });
    return { ...i, material: id } as Item;
  });
  return made.size ? { model: { ...model, items }, find: (id) => made.get(id) ?? find(id) } : { model, find };
}

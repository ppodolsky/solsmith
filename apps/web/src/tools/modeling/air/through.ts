import type { FramingModel } from '@buildkit/framing';
import type { Shape } from '@/stage/Stage';
import { itemLayer, shapesOf } from '../design/scene';
import type { Layer } from '../model/editor';

const [HOUSE, WINDOW] = [0.1, 0.45]; // how much is seen of what the air goes through
/** Layers inside walls and roofs that were made as a whole: they would only darken the picture. */
const INSIDE: readonly Layer[] = ['insulation', 'sheathing', 'battens'];

/** The model as if of glass, with its ducts, its vents and what is `shown` in full. */
export function seenThrough(model: FramingModel, shown: readonly string[]): Shape[] {
  const airy = new Set(model.items.filter((i) => itemLayer(i) === 'ducts').map((i) => i.id));
  const windows = new Set(model.items.filter((i) => i.kind === 'panel' && i.role === 'window').map((i) => i.id));
  const sticks = new Set(model.items.filter((i) => i.kind === 'member').map((i) => i.id));
  const picked = new Set(shown);
  const made = new Set(model.groups.filter((g) => g.made).map((g) => g.id));
  const seen = model.items.filter((i) => !(i.group && made.has(i.group) && INSIDE.includes(itemLayer(i))) || picked.has(i.id));
  return shapesOf({ ...model, items: seen }, shown, []).map((s): Shape => {
    if (s.backdrop || airy.has(s.id) || picked.has(s.id)) return s;
    return windows.has(s.id) ? { ...s, opacity: WINDOW } : { ...s, opacity: HOUSE, edges: !sticks.has(s.id) };
  });
}

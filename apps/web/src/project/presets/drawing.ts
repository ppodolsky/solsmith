import { FileError, type Kit, type Vec3 } from '@buildkit/framing';
import type { Json } from '@buildkit/script';
import { drawingExtent, documentExtent, emptyDocument, isPile, mergeDocuments, pilesOf, removeEntities, type BackgroundDrawing, type PileDesign, type Vec2 } from '@/tools/drawing/model/deps'; // prettier-ignore
import { parseProject } from '@/tools/drawing/model/parse';
import type { DesignState } from '@/tools/drawing/model/project';
import { materialOfPile, PILE_ABOVE, PILE_DEPTH } from '../above';
import { withDrawing, type Sheet } from '../drawing';

/** What only a drawing from above has, as a preset keeps it: in the words of a project file. */

export interface KeptDrawing extends Pick<DesignState, 'doc' | 'backgrounds'> {
  /** What its piles are like where they do not say it themselves; earlier versions did not keep it. */
  readonly defaults?: DesignState['defaults'];
}

type Raw = Readonly<Record<string, unknown>>;

/** The drawing of a kit, checked; null when it has none. Throws a `FileError`. */
export function drawingIn({ drawing }: Pick<Kit, 'drawing'>): KeptDrawing | null {
  if (drawing === undefined) return null;
  const { backgrounds = [], defaults, ...doc } = Object(drawing) as Raw;
  const read = parseProject({ design: { doc, backgrounds, defaults } })?.design;
  if (!read) throw new FileError('damaged');
  return { doc: read.doc, backgrounds: read.backgrounds, ...(defaults !== undefined && { defaults: read.defaults }) };
}
export const kitOf = ({ doc, backgrounds, defaults }: KeptDrawing): Kit => ({
  items: [],
  groups: [],
  materials: [],
  drawing: { ...doc, backgrounds, ...(defaults && { defaults }) } as unknown as Json,
});

/** The drawing, or what is on these points of it, with its lower left corner at 0, 0; null when there is nothing. */
export function takeDrawing({ doc, backgrounds, defaults }: KeptDrawing, points?: ReadonlySet<string>): KeptDrawing | null {
  const part = points ? removeEntities(doc, { points: doc.points.filter((p) => !points.has(p.id)).map((p) => p.id) }) : doc;
  const under = points ? [] : backgrounds;
  const extent = [...documentExtent(part), ...drawingExtent(under)];
  if (!extent.length) return null;
  const corner = { x: Math.min(...extent.map((p) => p.x)), y: Math.min(...extent.map((p) => p.y)) };
  return {
    doc: mergeDocuments(emptyDocument(), part, { x: -corner.x, y: -corner.y }, counted()),
    backgrounds: under.map((b): BackgroundDrawing => ({ ...b, offset: { x: b.offset.x - corner.x, y: b.offset.y - corner.y } })),
    // said in full: what is usual here need not be usual where it goes
    ...(defaults && { defaults: { ...defaults, depth: defaults.depth ?? PILE_DEPTH, above: defaults.above ?? PILE_ABOVE } }),
  };
}
const counted = () => {
  let n = 0;
  return (prefix: string) => `${prefix}${++n}`;
};

/** Puts a kept drawing in with its corner at a place. Its piles stay as they were, whatever is usual here. */
export function putDrawing(s: Sheet, { doc, backgrounds, defaults }: KeptDrawing, at: Vec2 | Vec3, id: () => string): Sheet {
  const isEmpty = !pilesOf(s.design.doc).length && !s.design.backgrounds.length;
  const usual = isEmpty && defaults ? { ...s.design.defaults, ...defaults } : s.design.defaults;
  const own = defaults ? { ...doc, elements: doc.elements.map((e) => (isPile(e) ? said(e, defaults, usual) : e)) } : doc;
  const next = withDrawing({ ...s, design: { ...s.design, defaults: usual } }, { doc: own, backgrounds }, { x: at.x, y: at.y }, id);
  return { design: next.design, fieldwork: next.fieldwork };
}

type Pile = Extract<PileDesign['elements'][number], { type: 'pile' }>;
/** A pile that says itself what is not as usual here. */
function said(e: Pile, was: DesignState['defaults'], usual: DesignState['defaults']): Pile {
  const isSame = (k: 'depth' | 'above' | 'pile') => was[k] === undefined || was[k] === usual[k];
  const { diameter, ...rest } = e;
  const material = isSame('pile') || e.model || !was.pile ? undefined : materialOfPile(e, was, was.pile).id;
  return {
    ...rest,
    ...(material ? { model: material } : diameter !== undefined && { diameter }),
    ...(!isSame('depth') && { depth: e.depth ?? was.depth! }),
    ...(!isSame('above') && { above: e.above ?? was.above! }),
  };
}

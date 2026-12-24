import { DoneWith, ScriptError, type Json, type Language, type Verb } from '@buildkit/script';
import {
  addConstraints,
  addRectangle,
  computePlan,
  CONTAINER_TYPES,
  distance,
  documentExtent,
  dragPoint,
  drawingExtent,
  emptyDocument,
  emptyMeasurement,
  GRID_COUNT_RANGE,
  GRID_MAX_PILES,
  GRID_SPACING_RANGE,
  HEAD_RANGE,
  INSET_RANGE,
  instantiateContainers,
  isContainerType,
  isPile,
  isValidGrid,
  mergeDocuments,
  pairKey,
  pileGrid,
  pilesOf,
  readings,
  recommendedPairs,
  removeEntities,
  rng,
  scatter,
  setPointPosition,
  solveDocument,
  type CadConstraint,
  type ConstraintDraft,
  type Corner,
  type DrawingElement,
  type Measurement,
  type PileDesign,
  type Removal,
  type Vec2,
} from '@/tools/drawing/model/deps';
import { parseProject, parseTemplate } from '@/tools/drawing/model/parse';
import { type DesignState, type FieldworkState } from '@/tools/drawing/model/project';

/** What the history of a drawing is about: the drawing and the field work, not how it is looked at. */
export interface Sheet {
  readonly design: DesignState;
  readonly fieldwork: FieldworkState;
}
type NewId = () => string;

/** Stands for the point that is about to be made, in the relations that tie it down. */
export const NEW_POINT = 'new';

export const nextLabel = (elements: readonly DrawingElement[]): string => {
  const piles = elements.filter(isPile);
  const used = new Set(piles.map((e) => e.label));
  for (let n = piles.length + 1; ; n++) if (!used.has(`C${n}`)) return `C${n}`;
};

/** Labels for the piles from index `start` on: numbers continue (C7, C8 …), names the user gave stay if free. */
export function continueLabels(elements: readonly DrawingElement[], start: number): DrawingElement[] {
  const out = elements.slice(0, start);
  for (const e of elements.slice(start)) {
    const keep = !isPile(e) || (!/^C\d+$/.test(e.label) && !out.some((o) => isPile(o) && o.label === e.label));
    out.push(keep ? e : { ...e, label: nextLabel(out) });
  }
  return out;
}

/** Drops measurements and pins of piles that no longer exist. */
export function pruned(fw: FieldworkState, doc: PileDesign): FieldworkState {
  const ids = new Set(doc.elements.filter(isPile).map((e) => e.id));
  return {
    ...fw,
    measurements: fw.measurements.filter((m) => ids.has(m.a) && ids.has(m.b)),
    pinned: fw.pinned.filter((id) => ids.has(id)),
    ...(fw.moved ? { moved: fw.moved.filter((id) => ids.has(id)) } : {}),
  };
}

const redesigned = (s: Sheet, design: DesignState): Sheet => ({ design, fieldwork: pruned(s.fieldwork, design.doc) });
const redrawn = (s: Sheet, doc: PileDesign): Sheet => redesigned(s, { ...s.design, doc });
const inField = (s: Sheet, patch: Partial<FieldworkState>): Sheet => ({ ...s, fieldwork: { ...s.fieldwork, ...patch } });
const toggled = (list: readonly string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

/** Existing rows plus any missing pair of the recommended set. */
function allRows({ design, fieldwork }: Sheet, id: NewId): Measurement[] {
  const plan = computePlan({
    piles: pilesOf(design.doc),
    measurements: [],
    tolerance: fieldwork.tolerance,
    pinned: new Set(),
    parametric: fieldwork.parametric,
  });
  const have = new Set(fieldwork.measurements.map((m) => pairKey(m.a, m.b)));
  const missing = recommendedPairs(plan.measured).filter((p) => !have.has(pairKey(p.a, p.b)));
  return [...fieldwork.measurements, ...missing.map((p) => emptyMeasurement(id(), p.a, p.b))];
}

/** Readings of the piles ticked as moved are from before the move: they wait to be taken again. */
function remeasuring(fw: FieldworkState): FieldworkState {
  const moved = new Set(fw.moved);
  return {
    ...fw,
    moved: [],
    measurements: fw.measurements.map((m) =>
      (moved.has(m.a) || moved.has(m.b)) && m.reading != null ? { ...m, previous: m.reading, reading: null } : m,
    ),
  };
}

// ---- reading what a command was given ----

/** Containers in one row; a site takes a few. */
export const CONTAINERS_MAX = 6;

const text = (v: Json | undefined, what: string): string => {
  if (typeof v !== 'string') throw new ScriptError(`${what} has to be a text in quotes`);
  return v;
};
const number = (v: Json | undefined, what: string): number => {
  if (typeof v !== 'number') throw new ScriptError(`${what} has to be a number`);
  return v;
};
const fields = (v: Json | undefined): Readonly<Record<string, Json | undefined>> => {
  if (v === undefined) return {};
  if (v === null || typeof v !== 'object' || Array.isArray(v)) throw new ScriptError('options go in { name: value }');
  return v as Readonly<Record<string, Json | undefined>>;
};
const spot = (v: Json | undefined): Vec2 => {
  const [x, y] = Array.isArray(v) ? (v as readonly Json[]) : [];
  return { x: number(x, 'x of [x, y]'), y: number(y, 'y of [x, y]') };
};
/** `[x, y]`, an id of a point, or a new point with the relations that tie it down. */
function corner(doc: PileDesign, v: Json | undefined): Corner {
  if (typeof v === 'string') {
    const point = pointOf(doc, v);
    return { at: point, point: point.id };
  }
  if (Array.isArray(v)) return { at: spot(v) };
  const { at, ties } = fields(v);
  return { at: spot(at), infer: (id) => relations(doc, ties, id) };
}
/** A point by its id, or by the label or id of the pile on it. */
function pointOf(doc: PileDesign, v: Json | undefined): PileDesign['points'][number] {
  const said = text(v, 'a point');
  const own = doc.points.find((p) => p.id === said);
  const under = own ?? doc.points.find((p) => p.id === doc.elements.find((e) => isPile(e) && (e.label === said || e.id === said))?.point);
  if (!under) throw new ScriptError(`there is no point "${said}"`);
  return under;
}
/** Relations about points or about piles; `fresh` is the id of the point that is being made. */
const relations = (doc: PileDesign, v: Json | undefined, fresh?: string): ConstraintDraft[] => {
  const point = (said: Json): Json => {
    if (said === NEW_POINT && fresh !== undefined) return fresh;
    const pile = doc.elements.find((e) => isPile(e) && e.label === said);
    return typeof said !== 'string' || doc.points.some((p) => p.id === said) || !pile ? said : pile.point;
  };
  return (Array.isArray(v) ? (v as readonly Json[]) : []).map(
    (r) =>
      Object.fromEntries(
        Object.entries(fields(r)).map(([k, x]) => [k, k === 'kind' || x === undefined ? x : point(x)]),
      ) as unknown as ConstraintDraft,
  );
};
const known = (list: readonly { readonly id: string }[], v: Json | undefined, what: string): string => {
  const id = text(v, what);
  if (!list.some((x) => x.id === id)) throw new ScriptError(`there is no ${what} "${id}"`);
  return id;
};
/** A pile by its id or by its label. */
const pile = (s: Sheet, v: Json | undefined): string => {
  const said = text(v, 'a pile');
  const found = s.design.doc.elements.find((e) => isPile(e) && (e.id === said || e.label === said));
  if (!found) throw new ScriptError(`there is no pile "${said}"`);
  return found.id;
};

/** The corner's point: the one it is on, or a new one tied down as its snap implies. */
function onPoint(doc: PileDesign, c: Corner, id: NewId): { doc: PileDesign; point: string } {
  if (c.point) return { doc, point: c.point };
  const point = id();
  const placed: PileDesign = { ...doc, points: [...doc.points, { id: point, x: c.at.x, y: c.at.y }] };
  return { doc: c.infer ? addConstraints(placed, c.infer(point), id).doc : placed, point };
}
const withElement = (doc: PileDesign, e: DrawingElement): PileDesign => ({ ...doc, elements: [...doc.elements, e] });
const newPile = (s: Sheet, doc: PileDesign, id: string, point: string, setout: Json | undefined): PileDesign =>
  withElement(doc, {
    id,
    type: 'pile',
    point,
    label: nextLabel(s.design.doc.elements),
    head: s.design.defaults.head,
    setout: setout === 'derive' ? 'derive' : 'measure',
  });

/** A design from a command, checked like one from a file. */
function design(v: Json | undefined): DesignState {
  const read = parseProject({ design: v })?.design;
  if (!read) throw new ScriptError('this is not a drawing');
  return read;
}
function preset(v: Json | undefined) {
  const read = parseTemplate(v);
  if (!read) throw new ScriptError('this is not a preset');
  return read;
}
/** The sheet after a change to parts of its field work or drawing, or an error if the change broke it. */
function sound(s: Sheet): Sheet {
  const read = parseProject({ ...s, view: {} });
  const whole = read && read.design.doc.elements.length === s.design.doc.elements.length && read.design.doc.constraints.length === s.design.doc.constraints.length; // prettier-ignore
  if (!whole) throw new ScriptError('something in it is missing or out of range');
  return s;
}

/** Where the next thing goes: 2 m to the right of all that is drawn. */
export function besides({ doc, backgrounds }: Pick<DesignState, 'doc' | 'backgrounds'>): Vec2 {
  const xs = [...documentExtent(doc), ...drawingExtent(backgrounds)].map((p) => p.x);
  return { x: xs.length ? Math.max(...xs) + 2000 : 0, y: 0 };
}
/** The drawing with another one in it, its 0, 0 at `offset`. */
export function withDrawing(s: Sheet, content: Pick<DesignState, 'doc' | 'backgrounds'>, offset: Vec2, id: NewId): Sheet {
  const { doc: old, backgrounds: there } = s.design;
  const merged = mergeDocuments(old, content.doc, offset, id);
  const doc = { ...merged, elements: continueLabels(merged.elements, old.elements.length) };
  const used = new Set(there.map((b) => b.id));
  const backgrounds = content.backgrounds.map((b) => ({ ...b, id: used.has(b.id) ? id() : b.id, offset: { x: b.offset.x + offset.x, y: b.offset.y + offset.y } })); // prettier-ignore
  return { ...s, design: { ...s.design, backgrounds: [...there, ...backgrounds], doc: solveDocument(doc).doc } };
}
/** A number of a command that has a usual value and has to be in a range. */
function within(v: Json | undefined, usual: number, [min, max]: readonly [number, number], what: string): number {
  const n = v === undefined ? usual : number(v, what);
  if (n < min || n > max) throw new ScriptError(`${what} is from ${min} to ${max}`);
  return n;
}

type Act = Verb<Sheet>;

const VERBS = {
  point: {
    says: 'marks a point; gives its id. `ties` are relations that hold it, about "new"',
    takes: '[x, y] | { at: [x, y], ties }',
    example: 'point([1000, 500])',
    run: (s, [at], id) => {
      const { doc, point } = onPoint(s.design.doc, { ...corner(s.design.doc, at), point: undefined }, id);
      return new DoneWith(redrawn(s, doc), point);
    },
  },
  pile: {
    says: 'puts a pile on a new point or on a point there is; gives { point, id }',
    takes: '[x, y] | point id | { at, ties }, "measure" | "derive"?',
    example: 'pile([1000, 500])',
    run: (s, [at, setout], id) => {
      const { doc, point } = onPoint(s.design.doc, corner(s.design.doc, at), id);
      const there = doc.elements.find((e) => isPile(e) && e.point === point);
      if (there) return new DoneWith(s, { point, id: there.id });
      const own = id();
      return new DoneWith(redrawn(s, newPile(s, doc, own, point, setout)), { point, id: own });
    },
  },
  line: {
    says: 'draws a line between two points; gives its id',
    takes: 'point id, point id, { construction }?',
    example: 'line(point([0, 0]), point([6000, 0]))',
    run: (s, [a, b, options], id) => {
      const { doc } = s.design;
      const own = id();
      const ends = { a: pointOf(doc, a).id, b: pointOf(doc, b).id };
      const construction = fields(options).construction === true ? { construction: true } : {};
      return new DoneWith(redrawn(s, { ...doc, lines: [...doc.lines, { id: own, ...ends, ...construction }] }), own);
    },
  },
  rectangle: {
    says: 'draws a rectangle between two corners, with its two sizes; gives its points',
    takes: '[x, y], [x, y]',
    example: 'rectangle([0, 0], [6000, 2400])',
    run: (s, [from, to], id) => {
      const { doc } = s.design;
      const r = addRectangle(doc, corner(doc, from), corner(doc, to), id);
      return r ? new DoneWith(redrawn(s, r.doc), r.points) : s;
    },
  },
  circle: {
    says: 'draws a circle; gives the point in its middle',
    takes: '[x, y] | point id, radius',
    example: 'circle([1000, 1000], 300)',
    run: (s, [centre, r], id) => {
      const { doc, point } = onPoint(s.design.doc, corner(s.design.doc, centre), id);
      const radius = number(r, 'the radius');
      if (!(radius > 0)) throw new ScriptError('the radius has to be above 0');
      return new DoneWith(redrawn(s, withElement(doc, { id: id(), type: 'circle', point, label: '', r: radius })), point);
    },
  },
  label: {
    says: 'writes a text; gives its point',
    takes: '[x, y] | point id, text, height',
    example: 'label([1000, 1000], "Well", 100)',
    run: (s, [at, said, height], id) => {
      const { doc, point } = onPoint(s.design.doc, corner(s.design.doc, at), id);
      const e = { id: id(), type: 'text', point, label: text(said, 'the text'), height: number(height, 'the height') } as const;
      return new DoneWith(sound(redrawn(s, withElement(doc, e))), point);
    },
  },
  relate: {
    says: 'adds relations between points, as they stand in `drawing().constraints` without ids; gives { added, redundant }',
    takes: '[{ kind, … }]',
    example: 'const [a, b] = [point([0, 0]), point([3000, 100])]; relate([{ kind: "horizontal", a, b }])',
    run: (s, [drafts], id) => {
      const r = addConstraints(s.design.doc, relations(s.design.doc, drafts), id);
      const value = { added: r.added, redundant: r.redundant };
      return new DoneWith(r.added.length ? sound(redrawn(s, r.doc)) : s, value);
    },
  },
  setRelation: {
    says: 'changes a relation: the length of a dimension is `d`',
    takes: 'id, { d }',
    example: 'setRelation(relate([{ kind: "distance", a: point([0, 0]), b: point([3000, 0]), d: 3000 }]).added[0], { d: 3200 })',
    run: (s, [id, patch]) => {
      const { doc } = s.design;
      const own = known(doc.constraints, id, 'relation');
      const constraints = doc.constraints.map((c) => (c.id === own ? ({ ...c, ...fields(patch) } as CadConstraint) : c));
      return sound(redrawn(s, solveDocument({ ...doc, constraints }).doc));
    },
  },
  drag: {
    says: 'pulls a point somewhere; relations hold, dimensions give way',
    takes: 'point id, [x, y]',
    example: 'drag(point([0, 0]), [100, 0])',
    run: (s, [id, to]) => redrawn(s, dragPoint(s.design.doc, pointOf(s.design.doc, id).id, spot(to))),
  },
  putAt: {
    says: 'gives a point its coordinates',
    takes: 'point id, [x, y]',
    example: 'putAt(point([0, 0]), [100, 0])',
    run: (s, [id, to]) => redrawn(s, setPointPosition(s.design.doc, pointOf(s.design.doc, id).id, spot(to))),
  },
  setLine: {
    says: 'makes a line one of construction, or not',
    takes: 'id, { construction }',
    example: 'setLine(line(point([0, 0]), point([6000, 0])), { construction: true })',
    run: (s, [id, patch]) => {
      const own = known(s.design.doc.lines, id, 'line');
      const construction = fields(patch).construction === true;
      return redrawn(s, { ...s.design.doc, lines: s.design.doc.lines.map((l) => (l.id === own ? { ...l, construction } : l)) });
    },
  },
  pileGrid: {
    says: 'piles in rows with their relations: one step changed moves a whole row. `at` is the first of them; to the right of the drawing when left out',
    takes: '{ columns, rows, stepX, stepY, head?, at?: [x, y] }',
    example: 'pileGrid({ columns: 3, rows: 2, stepX: 3000, stepY: 2500 })',
    run: (s, [given], id) => {
      const { columns, rows, stepX, stepY, head, at } = fields(given);
      const grid = {
        columns: number(columns, 'columns'),
        rows: number(rows, 'rows'),
        dx: within(stepX, 0, GRID_SPACING_RANGE, 'stepX'),
        dy: within(stepY, 0, GRID_SPACING_RANGE, 'stepY'),
        head: within(head, s.design.defaults.head, HEAD_RANGE, 'head'),
      };
      const [, most] = GRID_COUNT_RANGE;
      if (!isValidGrid(grid)) throw new ScriptError(`at most ${most} columns and ${most} rows, and ${GRID_MAX_PILES} piles in all`);
      return withDrawing(s, { backgrounds: [], doc: pileGrid(grid) }, at === undefined ? besides(s.design) : spot(at), id);
    },
  },
  containerRow: {
    says: 'containers in a row, end to end, on piles with their relations; `inset` is from the outer edge of a container to the head of a pile. To the right of the drawing when `at` is left out',
    takes: `{ sizes: [${CONTAINER_TYPES.map((t) => `"${t}"`).join(' | ')}, …], piles?: false for none, head?, inset?, at?: [x, y] }`,
    example: 'containerRow({ sizes: ["20", "40"] })',
    run: (s, [given], id) => {
      const { sizes, piles, head, inset, at } = fields(given);
      const row = Array.isArray(sizes) ? (sizes as readonly Json[]).filter(isContainerType) : [];
      if (!row.length || row.length !== (sizes as readonly Json[]).length || row.length > CONTAINERS_MAX)
        throw new ScriptError(`sizes is a list of 1 to ${CONTAINERS_MAX} of ${CONTAINER_TYPES.map((t) => `"${t}"`).join(', ')}`);
      const { defaults } = s.design;
      const under = { head: within(head, defaults.head, HEAD_RANGE, 'head'), inset: within(inset, defaults.inset, INSET_RANGE, 'inset') };
      const { background, design: doc } = instantiateContainers(row, under, id());
      const content = { backgrounds: [background], doc: piles === false ? emptyDocument<DrawingElement>() : doc };
      return withDrawing(s, content, at === undefined ? besides(s.design) : spot(at), id);
    },
  },
  setPile: {
    says: 'changes a pile: label, setout ("measure" or "derive"), head, diameter, depth, above, model; null puts back what is usual',
    takes: 'id or label, { … }',
    example: 'setPile(pile([0, 0]).id, { label: "Gate" })',
    run: (s, [which, patch]) => changed(s, pile(s, which), patch),
  },
  setShape: {
    says: 'changes a circle (r, construction) or a text (label, height)',
    takes: 'id, { … }',
    example: 'circle([0, 0], 300); setShape(drawing().elements.slice(-1)[0].id, { r: 400 })',
    run: (s, [id, patch]) => changed(s, known(s.design.doc.elements.filter((e) => !isPile(e)), id, 'circle or text'), patch), // prettier-ignore
  },
  erase: {
    says: 'takes things of the drawing away',
    takes: '{ points?, lines?, elements?, constraints? }: lists of ids',
    example: 'erase({ points: [point([0, 0])] })',
    run: (s, [what]) => redrawn(s, removeEntities(s.design.doc, fields(what) as unknown as Removal)),
  },
  usePreset: {
    says: 'puts a preset in place of the drawing',
    takes: '{ backgrounds, doc }, defaults?',
    example: 'usePreset({ backgrounds: [], doc: { points: [], lines: [], constraints: [], elements: [] } })',
    old: true,
    run: (s, [content, defaults]) => {
      const { backgrounds, doc } = preset(content);
      const usual = defaults === undefined ? s.design.defaults : { ...s.design.defaults, ...fields(defaults) };
      return sound(redesigned(s, { backgrounds, doc: solveDocument(doc).doc, defaults: usual }));
    },
  },
  addPreset: {
    says: 'puts a preset to the right of what is there',
    takes: '{ backgrounds, doc }',
    example: 'addPreset({ backgrounds: [], doc: { points: [], lines: [], constraints: [], elements: [] } })',
    old: true,
    run: (s, [given], id) => withDrawing(s, preset(given), besides(s.design), id),
  },
  setBackground: {
    says: 'moves, turns, hides or renames a background: name, offset: { x, y }, rotation, visible',
    takes: 'id, { … }',
    example: 'setBackground(drawing().backgrounds[0].id, { rotation: 90 })',
    run: (s, [id, patch]) => {
      const own = known(s.design.backgrounds, id, 'background');
      const given = Object.fromEntries(Object.entries(fields(patch)).filter(([k]) => k !== 'id' && k !== 'shapes'));
      const backgrounds = s.design.backgrounds.map((b) => (b.id === own ? { ...b, ...given } : b));
      const next = { ...s, design: { ...s.design, backgrounds } };
      if (design(next.design as unknown as Json).backgrounds.length !== backgrounds.length) throw new ScriptError('it cannot be put like that'); // prettier-ignore
      return next;
    },
  },
  removeBackground: {
    says: 'takes a background away',
    takes: 'id',
    example: 'removeBackground(drawing().backgrounds[0].id)',
    run: (s, [id]) => {
      const own = known(s.design.backgrounds, id, 'background');
      return { ...s, design: { ...s.design, backgrounds: s.design.backgrounds.filter((b) => b.id !== own) } };
    },
  },
  defaults: {
    says: 'what new piles are like: head (side of the plate), inset, pile (material), depth, above, in mm',
    takes: '{ head?, inset?, pile?, depth?, above? }',
    example: 'defaults({ head: 250 })',
    run: (s, [patch]) => {
      const next = { ...s.design, defaults: { ...s.design.defaults, ...fields(patch) } };
      return { ...s, design: { ...s.design, defaults: design(next as unknown as Json).defaults } };
    },
  },
  setDrawing: {
    says: 'puts another drawing in place of this one, in the form `drawing()` gives, with { backgrounds, doc, defaults }',
    takes: '{ backgrounds, doc, defaults }',
    example:
      'setDrawing({ backgrounds: [], doc: { points: [], lines: [], constraints: [], elements: [] }, defaults: { head: 200, inset: 0 } })',
    run: (s, [given]) => redesigned(s, design(given)),
  },
  measure: {
    says: 'adds a row to measure between two piles; gives its id',
    takes: 'pile, pile, { reading }?',
    example: 'measure("C1", "C2", { reading: 5650 })',
    run: (s, [a, b, more], id) => {
      const own = id();
      const { reading } = fields(more);
      const row = { ...emptyMeasurement(own, pile(s, a), pile(s, b)), ...(reading === undefined ? {} : { reading: number(reading, 'the reading') }) }; // prettier-ignore
      return new DoneWith(inField(s, { measurements: [...s.fieldwork.measurements, row] }), own);
    },
  },
  setMeasurement: {
    says: 'changes a measured row: reading, correctionA, correctionB in mm; null for none',
    takes: 'id, { … }',
    example: 'setMeasurement(measure("C1", "C2"), { reading: 5650 })',
    run: (s, [id, given]) => {
      const own = known(s.fieldwork.measurements, id, 'measurement');
      const patch = fields(given) as Partial<Measurement>;
      const m = s.fieldwork.measurements.find((x) => x.id === own)!;
      // a new reading at a pile that was moved: the other readings from before the move are stale too
      const retaken = patch.reading != null && patch.reading !== m.reading && [m.a, m.b].some((p) => s.fieldwork.moved?.includes(p));
      const fw = retaken ? remeasuring(s.fieldwork) : s.fieldwork;
      const measurements = fw.measurements.map((x) =>
        x.id !== own ? x : patch.reading != null ? { ...x, ...patch, previous: null } : { ...x, ...patch },
      );
      return { ...s, fieldwork: { ...fw, measurements } };
    },
  },
  removeMeasurement: {
    says: 'takes a measured row away',
    takes: 'id',
    example: 'removeMeasurement(measure("C1", "C2"))',
    run: (s, [id]) => {
      const own = known(s.fieldwork.measurements, id, 'measurement');
      return inField(s, { measurements: s.fieldwork.measurements.filter((m) => m.id !== own) });
    },
  },
  pin: {
    says: 'says that a pile stays where it is, or takes that back',
    takes: 'pile',
    example: 'pin("C1")',
    run: (s, [which]) => inField(s, { pinned: toggled(s.fieldwork.pinned, pile(s, which)) }),
  },
  moved: {
    says: 'ticks a pile as moved on site, or takes that back',
    takes: 'pile',
    example: 'moved("C1")',
    run: (s, [which]) => inField(s, { moved: toggled(s.fieldwork.moved ?? [], pile(s, which)) }),
  },
  remeasure: {
    says: 'the ticked piles are in place: their readings wait to be taken again',
    takes: '',
    example: 'remeasure()',
    run: (s) => ({ ...s, fieldwork: remeasuring(s.fieldwork) }),
  },
  fieldwork: {
    says: 'how the plan of moves is worked out: tolerance in mm, parametric "derived" or "measured"',
    takes: '{ tolerance?, parametric? }',
    example: 'fieldwork({ tolerance: 5 })',
    run: (s, [patch]) => {
      const { tolerance = s.fieldwork.tolerance, parametric = s.fieldwork.parametric } = fields(patch);
      if (parametric !== 'derived' && parametric !== 'measured') throw new ScriptError('parametric is "derived" or "measured"');
      return inField(s, { tolerance: Math.max(0.5, number(tolerance, 'tolerance')), parametric });
    },
  },
  readAsDrawn: {
    says: 'fills in readings as they would be with every pile in place',
    takes: '',
    example: 'readAsDrawn()',
    run: (s, _, id) => {
      const at = new Map(pilesOf(s.design.doc).map((p) => [p.id, p]));
      const full = (m: Measurement) => distance(at.get(m.a)!, at.get(m.b)!) + (m.correctionA ?? 0) + (m.correctionB ?? 0);
      return inField(s, { measurements: allRows(s, id).map((m) => (at.has(m.a) && at.has(m.b) ? { ...m, reading: full(m) } : m)) });
    },
  },
  readScattered: {
    says: 'fills in readings of a made-up field with piles out of place, for trying things out; a seed gives the same field again',
    takes: 'seed?',
    example: 'readScattered(7)',
    run: (s, [seed], id) => {
      const actual = scatter(pilesOf(s.design.doc), rng(seed === undefined ? 1 : number(seed, 'the seed')));
      const rows = allRows(s, id).filter((m) => actual.has(m.a) && actual.has(m.b));
      const values = readings(actual, rows);
      return inField(s, { measurements: rows.map((m, i) => ({ ...m, reading: values[i]! })) });
    },
  },
} as const satisfies Readonly<Record<string, Act>>;

const SIZES = ['head', 'diameter', 'depth', 'r', 'height'] as const;
/** Changes an element; null in the patch takes a field away. */
function changed(s: Sheet, id: string, patch: Json | undefined): Sheet {
  const given = fields(patch);
  for (const k of SIZES) if (given[k] != null && !(number(given[k], k) > 0)) throw new ScriptError(`${k} has to be above 0`);
  const elements = s.design.doc.elements.map((e) => {
    if (e.id !== id) return e;
    const all = { ...e, ...given, id: e.id, type: e.type, point: e.point };
    return Object.fromEntries(Object.entries(all).filter(([, v]) => v !== null)) as unknown as DrawingElement;
  });
  return sound(redrawn(s, { ...s.design.doc, elements }));
}

const json = (v: unknown) => JSON.parse(JSON.stringify(v ?? null)) as Json;

export const DRAWING = {
  verbs: VERBS,
  queries: {
    drawing: {
      says: 'the whole drawing: { points, lines, constraints, elements, backgrounds, defaults }; piles, circles and texts are elements',
      takes: '',
      example: 'drawing().elements.length',
      answer: ({ design: d }) => json({ ...d.doc, backgrounds: d.backgrounds, defaults: d.defaults }),
    },
    pileList: {
      says: 'every pile with its label and place: { id, label, x, y, point, … }',
      takes: '',
      example: 'pileList().map((p) => p.label)',
      answer: ({ design: d }) => json(pilesOf(d.doc)),
    },
    measurements: {
      says: 'what was measured on site',
      takes: '',
      example: 'measurements().filter((m) => m.reading === null)',
      answer: ({ fieldwork: f }) => json(f.measurements),
    },
    plan: {
      says: 'which way and how far each pile has to be moved, from the readings',
      takes: '',
      example: 'plan()',
      answer: ({ design: d, fieldwork: f }) =>
        json(computePlan({ piles: pilesOf(d.doc), measurements: f.measurements, tolerance: f.tolerance, pinned: new Set(f.pinned), parametric: f.parametric })), // prettier-ignore
    },
  },
} as const satisfies Language<Sheet>;

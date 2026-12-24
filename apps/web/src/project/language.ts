import {
  ABOUT_ASKING,
  ABOUT_BUILDING,
  BUILDING,
  commandNow,
  containerBox,
  findMaterial,
  fromFile,
  isPileMaterial,
  modelOf,
  ownMaterials,
  planLinkOf,
  prune,
  PLAN_NAME,
  presetOf,
  applySheet,
  readModel,
  settle,
  sheetChanges,
  vec,
  versionOf,
  WORLD_VERSION,
  worldOf,
  writeWorld,
  checked,
  known,
  placeFor,
  asPoint,
  putObjects,
  readObjects,
  reframed,
  recipeVerbs,
  withoutRecipe,
  FileError,
  type FramingModel,
  type Project,
  type Recipe,
  type Vec3,
} from '@buildkit/framing';
import {
  command,
  DoneWith,
  manual,
  ScriptError,
  Timeline,
  type Command,
  type Json,
  type Language,
  type Log,
  type Verb,
} from '@buildkit/script';
import { sameJson } from '@/lib/same';
import { parseProject } from '@/tools/drawing/model/parse';
import { blankProject, type DesignState } from '@/tools/drawing/model/project';
import { planSheetOf, REFERENCE_ID, withChanges } from './above';
import { besides, DRAWING, nextLabel, pruned, type Sheet } from './drawing';
import { drawingIn, putDrawing } from './presets/drawing';

/**
 * A project: what stands on the site in 3D, and its drawing from above with the relations and
 * measurements only a drawing has. Piles and containers are in both, so each command, whichever
 * side it is about, leaves the two in step. There is one language and one history.
 */
export interface Whole extends Project, Sheet {}

/** The drawing's name in the model, unless an earlier version gave it another. */
const SHEET = 'plan';
const { name: NAME, size: SIZE } = containerBox('', '20', 'standard', vec(0, 0, 0));
const NEW_BOX = { name: NAME, height: SIZE.z };

/** The pile of the country a project is in. */
export const usualPile = (m: FramingModel) => presetOf(m.preset).defaults.pile;
const finder = (m: FramingModel) => {
  const own = ownMaterials(m);
  return (id: string) => findMaterial(id, own);
};

/** After the drawing changed: its piles and containers in 3D. */
function raised(p: Whole): Whole {
  const { sheet } = planSheetOf(p.design, usualPile(p.model));
  const link = planLinkOf(p.model);
  const nothing = !Object.keys(sheet.piles).length && !Object.keys(sheet.boxes).length;
  if (link ? sameJson(link.last, sheet) : nothing) return p;
  return { ...p, model: applySheet(p.model, link?.sheet ?? SHEET, sheet, NEW_BOX) };
}

/** After the model changed: its piles and containers in the drawing, where relations may still shift them. */
function flattened(p: Whole, newId: () => string): Whole {
  const id = planLinkOf(p.model)?.sheet ?? SHEET;
  const find = finder(p.model);
  const changes = sheetChanges(p.model, id, find);
  if (!changes) return p;
  const usual = usualPile(p.model);
  const design = withChanges(p.design, changes, usual, (doc) => nextLabel(doc.elements), newId);
  const model = prune(settle(p.model, id, planSheetOf(design, usual).sheet, NEW_BOX, find));
  return { ...p, model, design, fieldwork: pruned(p.fieldwork, design.doc) };
}

/** Puts a model and a drawing together, either of which may be missing. */
export function joined({ name, model }: Project, sheet: Sheet | null): Whole {
  const { design, fieldwork } = sheet ?? blankProject();
  // without its drawing the model is all there is, and says nothing about what a drawing dropped
  const groups = model.groups.map(({ plan, ...g }) => (sheet && plan ? { ...g, name: PLAN_NAME, plan } : g));
  const whole: Whole = {
    name,
    model: { ...model, groups },
    fieldwork,
    design: {
      ...design,
      // earlier versions kept a picture of the model here
      backgrounds: design.backgrounds.filter((b) => b.id !== REFERENCE_ID),
      // said once, so that other standard sizes do not change what is drawn
      defaults: { ...design.defaults, pile: knownPile(design) ?? usualPile(model) },
    },
  };
  const used = new Set(design.doc.points.map((p) => p.id));
  let n = 0;
  const newId = () => {
    do n++;
    while (used.has(`pt${n}`));
    return `pt${n}`;
  };
  return flattened(raised(whole), newId);
}
const knownPile = ({ defaults: { pile } }: DesignState) => (pile && isPileMaterial(findMaterial(pile)) ? pile : undefined);

type Words<V> = { readonly [K in keyof V]: Verb<Whole> };
/** The verbs of one side, with the other kept in step. */
function inStep<S, V extends Readonly<Record<string, Verb<S>>>>(verbs: V, follow: (p: Whole, id: () => string) => Whole): Words<V> {
  const lift = (v: Verb<S>): Verb<Whole> => ({
    ...v,
    run: (p, args, id) => {
      const r = v.run(p as unknown as S, args, id);
      const { state, value, args: said } = r instanceof DoneWith ? (r as DoneWith<S>) : new DoneWith(r as S, null);
      if ((state as unknown) === p) return new DoneWith(p, value, said);
      return new DoneWith(follow({ ...p, ...state }, id), value, said);
    },
  });
  return Object.fromEntries(Object.entries(verbs).map(([k, v]) => [k, lift(v)])) as Words<V>;
}

const load: Verb<Whole> = {
  ...BUILDING.verbs.load,
  run: (_, [world]) => {
    try {
      return wholeOf(world);
    } catch (e) {
      throw e instanceof FileError ? new ScriptError('this is not a project, or something in it is out of range', undefined, e) : e;
    }
  },
};
/** Where the next thing goes: clear of what stands and of what is only drawn. */
function freeSpot(p: Whole): Vec3 {
  const spot = placeFor(p.model);
  const { x } = besides(p.design);
  return x > spot.x ? placeFor(p.model, [Math.ceil(x), 0]) : spot;
}

/** Objects may bring a drawing: it goes to the same place, and what is drawn in it comes to stand in 3D too. */
const put: Verb<Whole> = {
  ...BUILDING.verbs.put,
  run: (p, [given, at], id) => {
    const kit = known(
      p.model,
      checked(() => readObjects(given)),
    );
    const drawing = checked(() => drawingIn(kit));
    if (!kit.items.length && !drawing) throw new ScriptError('there is nothing in it');
    const place = at === undefined ? freeSpot(p) : placeFor(p.model, at);
    const { model, ids } = putObjects(p.model, kit, place, id);
    const standing = flattened({ ...p, model }, id);
    return new DoneWith(drawing ? raised({ ...standing, ...putDrawing(standing, drawing, place, id) }) : standing, ids);
  },
};

const VERBS = {
  ...inStep<Project, typeof BUILDING.verbs>(BUILDING.verbs, flattened),
  ...inStep<Sheet, typeof DRAWING.verbs>(DRAWING.verbs, raised),
  load,
  put,
  ...recipeVerbs<Whole>(
    () => LANGUAGE,
    inStep<Project, Pick<typeof BUILDING.verbs, 'remake'>>({ remake: BUILDING.verbs.remake }, flattened).remake,
    flattened,
  ),
};
/** The project without something a generator made, its drawing too. */
export const without = (p: Whole, r: Recipe): Whole => {
  let n = 0;
  return flattened(withoutRecipe(p, r), () => `gone-${++n}`);
};
const json = (v: unknown) => JSON.parse(JSON.stringify(v)) as Json;

export const LANGUAGE: Language<Whole> = {
  verbs: VERBS,
  queries: {
    ...BUILDING.queries,
    ...DRAWING.queries,
    freeSpot: { ...BUILDING.queries.freeSpot!, answer: (p) => asPoint(freeSpot(p)) },
    world: { ...BUILDING.queries.world!, answer: (p) => json(world(p)) },
  },
  after: (before, now, id) => {
    const model = reframed(before.model, now.model);
    return model === now.model ? now : flattened({ ...now, model }, id);
  },
};
export type VerbName = keyof typeof VERBS;
/** A command of this language. */
export const act = (verb: VerbName, ...args: readonly unknown[]): Command => command(verb, ...args);
export const newHistory = () => new Timeline<Whole>(LANGUAGE);
/** The history stored with an open project, whichever version kept it: it says the same today. */
export const readHistory = (history: Timeline<Whole>, log: unknown, whole: Whole, version: number): Log<Whole> =>
  history.restore(
    log,
    whole,
    (base) => readWhole(base, version),
    (c, before) => commandNow(c, before.model, version),
  );

const FROM_ABOVE = `The same project has a drawing from above, for setting out: points, lines, circles, texts and piles on points, with
relations that hold them together, and what was measured between piles on site. There a place is [x, y] and piles are called by
label or id; a pile also stands for the point under it.
Piles and containers are in both: change them on either side.`;
export const projectManual = (): string => manual(LANGUAGE, `${ABOUT_BUILDING}\n\n${FROM_ABOVE}\n\n${ABOUT_ASKING}`);

// ---- as text ----

const world = ({ name, model, design, fieldwork }: Whole) => {
  const { backgrounds, defaults, doc } = design;
  return { ...worldOf(name, model), drawing: { ...doc, backgrounds, defaults }, fieldwork };
};
/** The whole project as text, in words a person or an assistant can read. */
export const writeProject = (p: Whole): string => writeWorld(world(p));

type Raw = Readonly<Record<string, unknown>>;
const isObject = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Reads what `world()` gives. */
function wholeOf(raw: unknown): Whole {
  const project = modelOf(raw);
  const { drawing, fieldwork } = raw as Raw;
  if (!isObject(drawing)) return joined(project, null);
  const { backgrounds, defaults, ...doc } = drawing;
  const sheet = parseProject({ design: { doc, backgrounds: backgrounds ?? [], defaults }, fieldwork });
  if (!sheet) throw new FileError('damaged');
  return joined(project, sheet);
}

const DRAWING_FILE = 'buildkit.pile-field';
/** Reads a file of this or any earlier version, of a project, a model or a drawing. `empty` is what a drawing goes into. */
export function readFile(text: string, empty: FramingModel): Whole {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new FileError('notJson');
  }
  if (!isObject(raw)) throw new FileError('otherKind');
  if (raw.kind === DRAWING_FILE) {
    const sheet = parseProject(raw);
    if (!sheet) throw new FileError('damaged');
    return joined({ name: typeof raw.name === 'string' ? raw.name : '', model: empty }, sheet);
  }
  return raw.solsmith === undefined ? joined(fromFile(text), null) : wholeOf(raw);
}

/** What the library keeps: fields of both earlier kinds of entries side by side, so that each version finds its own. */
export const toEntry = ({ model, design, fieldwork }: Whole, view?: unknown): object => ({
  solsmith: WORLD_VERSION,
  ...model,
  design,
  fieldwork,
  view,
});
/** A library entry, whichever version of either editor saved it; null when it cannot be read. */
export function fromEntry(name: string, raw: unknown, empty: FramingModel, drawingOf: (id: string) => unknown): Whole | null {
  if (!isObject(raw)) return null;
  try {
    const model = Array.isArray(raw.items) ? readModel(raw, versionOf(raw)) : empty;
    const link = planLinkOf(model)?.sheet;
    const drawn = isObject(raw.design) ? raw : link === undefined ? null : drawingOf(link);
    const sheet = drawn ? parseProject(drawn) : null;
    if (isObject(raw.design) && !sheet) return null;
    return Array.isArray(raw.items) || sheet ? joined({ name, model }, sheet) : null;
  } catch {
    return null;
  }
}
/** Whether it can be read again once it is stored, with everything in it. */
export function isSound(p: Whole): boolean {
  try {
    const back = readWhole(p);
    const parts = ({ model, design: { doc, backgrounds }, fieldwork }: Whole) =>
      [model.items, doc.points, doc.lines, doc.constraints, doc.elements, backgrounds, fieldwork.measurements].map((l) => l.length).join();
    return parts(back) === parts(p);
  } catch {
    return false;
  }
}
/** A project out of a stored session or its history, as a version wrote it. */
export function readWhole(raw: unknown, version = WORLD_VERSION): Whole {
  const { name, model, design, fieldwork } = raw as Whole;
  const sheet = parseProject({ design, fieldwork });
  if (!sheet) throw new FileError('damaged');
  return { name: typeof name === 'string' ? name : '', model: readModel(model, version), design: sheet.design, fieldwork: sheet.fieldwork };
}

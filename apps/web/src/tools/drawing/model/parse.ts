import { isConstraint, isPile, type Measurement, type PileDesign } from './deps';
import { migrateV2, migrateV3, migrateV4 } from './migrate';
import { newProject, type DesignState, type FieldworkState, type ProjectData, type ViewState } from './project';

type Raw = Record<string, unknown>;

const isObject = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const positive = (v: unknown): v is number => num(v) && v > 0;
const str = (v: unknown): v is string => typeof v === 'string';
const list = (v: unknown): Raw[] => (Array.isArray(v) ? v.filter(isObject) : []);
const numOrNull = (v: unknown): number | null => (num(v) ? v : null);

/**
 * The one way a project gets into the app — this device's session, the library, the cloud or a file.
 * Library entries and files don't reliably say which version wrote them, so the version is told from
 * the shape; older ones are migrated, and references to things that don't exist are dropped.
 * Returns null when it isn't a drawing at all.
 */
export function parseProject(raw: unknown): ProjectData | null {
  if (!isObject(raw) || !isObject(raw.design)) return null;
  try {
    const d = raw.design;
    if (isObject(d.doc) && Array.isArray(d.backgrounds)) return clean(raw);
    if (isObject(d.doc)) return clean(migrateV4(raw) as unknown as Raw);
    if (Array.isArray(d.piles))
      return clean((list(d.piles).some((p) => isObject(p.def)) ? migrateV2(raw) : migrateV3(raw)) as unknown as Raw);
    if (isObject(d.template)) return clean(migrateV4(raw) as unknown as Raw);
  } catch (e) {
    console.warn('unreadable project:', e);
  }
  return null;
}

/** A saved preset (background drawings + drawing), or null. */
export function parseTemplate(raw: unknown): Pick<DesignState, 'backgrounds' | 'doc'> | null {
  if (!isObject(raw)) return null;
  const design = parseProject({ design: { ...raw, backgrounds: raw.backgrounds ?? [] } })?.design;
  return design ? { backgrounds: design.backgrounds, doc: design.doc } : null;
}

function clean(raw: Raw): ProjectData | null {
  const base = newProject();
  const d = raw.design as Raw;
  const doc = cleanDoc(d.doc as Raw);
  if (!doc) return null;
  const defaults = isObject(d.defaults) ? d.defaults : {};
  const design: DesignState = {
    backgrounds: list(d.backgrounds).filter(
      (b) =>
        str(b.id) &&
        Array.isArray(b.shapes) &&
        b.shapes.every(isObject) &&
        isObject(b.offset) &&
        num(b.offset.x) &&
        num(b.offset.y) &&
        num(b.rotation),
    ) as unknown as DesignState['backgrounds'],
    doc,
    defaults: {
      head: num(defaults.head) ? defaults.head : base.design.defaults.head,
      inset: num(defaults.inset) ? defaults.inset : base.design.defaults.inset,
      ...(str(defaults.pile) ? { pile: defaults.pile } : {}),
      ...(positive(defaults.depth) ? { depth: defaults.depth } : {}),
      ...(num(defaults.above) && defaults.above >= 0 ? { above: defaults.above } : {}),
    },
  };
  const view = isObject(raw.view) ? raw.view : {};
  return {
    design,
    fieldwork: cleanFieldwork(isObject(raw.fieldwork) ? raw.fieldwork : {}, doc, base.fieldwork),
    view: {
      exaggeration: num(view.exaggeration) ? view.exaggeration : base.view.exaggeration,
      showLines: view.showLines !== false,
      showConstraints: view.showConstraints !== false,
      showModel: view.showModel !== false,
    } satisfies ViewState,
  };
}

function cleanDoc(raw: Raw): PileDesign | null {
  if (!Array.isArray(raw.points) || !Array.isArray(raw.elements)) return null;
  const points = list(raw.points).filter((p) => str(p.id) && num(p.x) && num(p.y));
  const ids = new Set(points.map((p) => p.id));
  const has = (id: unknown) => ids.has(id);
  return {
    points,
    lines: list(raw.lines).filter((l) => str(l.id) && has(l.a) && has(l.b)),
    constraints: list(raw.constraints).filter((c) => isConstraint(c, has)),
    elements: list(raw.elements)
      .filter((e) => str(e.id) && has(e.point))
      .flatMap((e) => {
        if (e.type === 'circle') return positive(e.r) ? [{ ...e, label: '' }] : [];
        if (e.type === 'text') return positive(e.height) && str(e.label) ? [e] : [];
        if (!num(e.head)) return [];
        const { depth, diameter, ...pile } = e;
        const label = str(e.label) ? e.label : '?';
        const sizes = { ...(positive(depth) && { depth }), ...(positive(diameter) && { diameter }) };
        return [{ ...pile, ...sizes, type: 'pile', label, setout: e.setout === 'derive' ? 'derive' : 'measure' }];
      }),
  } as unknown as PileDesign;
}

function cleanFieldwork(raw: Raw, doc: PileDesign, base: FieldworkState): FieldworkState {
  const piles = new Set(doc.elements.filter(isPile).map((e) => e.id));
  const measurements = list(raw.measurements)
    .filter((m) => str(m.id) && piles.has(m.a as string) && piles.has(m.b as string))
    .map((m) => ({
      ...m,
      reading: numOrNull(m.reading),
      correctionA: numOrNull(m.correctionA),
      correctionB: numOrNull(m.correctionB),
    })) as unknown as Measurement[];
  const ids = (v: unknown): string[] => (Array.isArray(v) ? v.filter((id): id is string => str(id) && piles.has(id)) : []);
  // earlier versions kept a pile in `moved` while its readings waited; now those readings say it themselves
  const waits = (id: string) => measurements.some((m) => (m.a === id || m.b === id) && m.reading == null && m.previous != null);
  return {
    measurements,
    tolerance: num(raw.tolerance) && raw.tolerance >= 0.5 ? raw.tolerance : base.tolerance,
    pinned: ids(raw.pinned),
    parametric: raw.parametric === 'measured' ? 'measured' : 'derived',
    moved: ids(raw.moved).filter((id) => !waits(id)),
  };
}

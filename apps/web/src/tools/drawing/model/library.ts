import { useAuth } from '@/app/backend/auth';
import { library, registerSync } from '@/app/sketches';
import i18n from '@/i18n';
import { sameJson } from '@/lib/same';
import { writing } from '@/lib/storage';
import { useCadEditor } from '@/cad';
import { isPile, pilesOf } from './deps';
import { parseProject } from './parse';
import { blankProject, newProject, type DesignState, type ProjectData } from './project';
import { useProject, type SketchIdentity } from './store';
import { TEMPLATE_TOOL } from './templates';

/** Where this tool's sketches are kept: its first name, so that earlier ones are still found. */
export const TOOL_ID = 'piles';

/** What a sketch's list entry shows, stored language-neutral (JSON) and translated when shown. */
export interface SketchCounts {
  readonly piles: number;
  readonly readings: number;
  /** Lines, circles and texts (sketches saved earlier don't say). */
  readonly shapes?: number;
}

const summary = (d: ProjectData): string =>
  JSON.stringify({
    piles: pilesOf(d.design.doc).length,
    readings: d.fieldwork.measurements.filter((m) => m.reading != null).length,
    shapes: d.design.doc.lines.length + d.design.doc.elements.filter((e) => !isPile(e)).length,
  } satisfies SketchCounts);

/** The counts in a stored summary (also understands the earlier "6 piles · 9 readings" text), or null. */
export function summaryCounts(text: string | undefined): SketchCounts | null {
  try {
    const c = JSON.parse(text ?? '') as Partial<SketchCounts>;
    if (typeof c.piles === 'number' && typeof c.readings === 'number')
      return { piles: c.piles, readings: c.readings, ...(typeof c.shapes === 'number' ? { shapes: c.shapes } : {}) };
  } catch {
    /* not JSON — maybe the older English form */
  }
  const m = /^(\d+) piles · (\d+) readings$/.exec(text ?? '');
  return m ? { piles: Number(m[1]), readings: Number(m[2]) } : null;
}

/** Same design and field work, whichever version of the app saved them; the view doesn't count. */
export function sameProject(a: unknown, b: unknown): boolean {
  const [p, q] = [parseProject(a), parseProject(b)];
  return !!p && !!q && sameJson(p.design, q.design) && sameJson(p.fieldwork, q.fieldwork);
}

const withoutIds = (d: DesignState) => ({ ...d, backgrounds: d.backgrounds.map((b) => ({ ...b, id: '' })) });

/** A new sketch nobody has done anything with isn't worth a place in the library. */
function untouched(name: string, d: ProjectData): boolean {
  return (
    name === i18n.t('project:sketch.untitled') &&
    [newProject(), blankProject()].some(
      (fresh) => sameJson(d.fieldwork, fresh.fieldwork) && sameJson(withoutIds(d.design), withoutIds(fresh.design)),
    )
  );
}

/** Writes the current sketch to the library (if it changed). */
export function saveCurrent(): void {
  const { sketch, design, fieldwork, view } = useProject.getState();
  const data: ProjectData = { design, fieldwork, view };
  if (library.foreign(sketch.id) || (!library.has(sketch.id) && untouched(sketch.name, data))) return;
  library.save({ id: sketch.id, tool: TOOL_ID, name: sketch.name, summary: summary(data), data });
}

function show(identity: SketchIdentity, data: ProjectData): void {
  useProject.getState().open(identity, data);
  useCadEditor.getState().select([]);
}

export function startNew(): void {
  saveCurrent();
  useProject.getState().reset();
  useCadEditor.getState().select([]);
}

/** Opens a sketch of the library; false if its content can't be read. */
export function openSketch(id: string): boolean {
  saveCurrent();
  const stored = library.load(id);
  const data = parseProject(stored?.data);
  if (!stored || !data) return false;
  show({ id: stored.id, name: stored.name }, data);
  return true;
}

/** Opens a project that comes from a file, as a sketch of its own. */
export function openAsNew(identity: SketchIdentity, data: ProjectData): void {
  saveCurrent();
  show(identity, data);
}

export function duplicateSketch(id: string, newId: string): void {
  const s = library.load(id);
  if (!s) return;
  library.save({ id: newId, tool: s.tool, name: i18n.t('project:sketch.copyName', { name: s.name }), summary: s.summary, data: s.data });
}

/** The open sketch's entry changed underneath it: show what is there now. */
function reload(id: string): void {
  if (useProject.getState().sketch.id !== id) return;
  const stored = library.load(id);
  if (!stored) {
    useProject.getState().reset();
    return useCadEditor.getState().select([]);
  }
  const data = parseProject(stored.data);
  if (data) show({ id, name: stored.name }, data);
}

const registerDrawings = () =>
  registerSync({
    tool: TOOL_ID,
    same: sameProject,
    flush: saveCurrent,
    onAdopted: reload,
    onKeptBoth: (id, copy) => {
      if (useProject.getState().sketch.id === id) useProject.setState({ sketch: { id: copy.id, name: copy.name } });
    },
  });

/** Keeps the library copy of the current sketch up to date, here and in the account. Call once at start-up. */
export function startAutosave(): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const save = () => writing(saveCurrent);
  const leaveForeign = () => {
    if (library.foreign(useProject.getState().sketch.id)) startNew();
  };
  // before the first save: it carries the rule for what counts as a change
  const stops = [
    registerDrawings(),
    registerSync({ tool: TEMPLATE_TOOL }), // the user's design templates travel too
    useProject.subscribe((s, prev) => {
      if (s.design === prev.design && s.fieldwork === prev.fieldwork && s.view === prev.view && s.sketch === prev.sketch) return;
      clearTimeout(timer);
      timer = setTimeout(save, 400);
    }),
    useAuth.subscribe((s, prev) => s.account?.id !== prev.account?.id && leaveForeign()),
  ];
  leaveForeign();
  save();
  window.addEventListener('pagehide', save);
  return () => {
    clearTimeout(timer);
    window.removeEventListener('pagehide', save);
    stops.forEach((stop) => stop());
  };
}

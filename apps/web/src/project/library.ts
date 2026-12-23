import { emptyModel, planLinkOf, type FramingModel } from '@buildkit/framing';
import { isPile, pilesOf } from '@buildkit/pile-field';
import { useAuth } from '@/app/backend/auth';
import type { SketchMeta } from '@/app/library';
import { library, registerSync, useLibrary } from '@/app/sketches';
import { useCadEditor } from '@/cad';
import i18n from '@/i18n';
import { uid } from '@/lib/id';
import { sameJson } from '@/lib/same';
import { writing } from '@/lib/storage';
import { blankProject } from '@/tools/drawing/model/project';
import { V1_KEY } from '@/tools/drawing/model/migrate';
import { parseProject } from '@/tools/drawing/model/parse';
import { TEMPLATE_TOOL } from '@/tools/drawing/model/templates';
import { drawWith, useEditor } from '@/tools/modeling/model/editor';
import { startPreset } from '@/tools/modeling/model/presets';
import { fromEntry, toEntry, type Whole } from './language';
import { blank, DRAWING_KEY, earlierProjects, example, MODEL_KEY, unsaved } from './sessions';
import { PROJECT_KEY, useProject, type OpenProject } from './store';

/**
 * Projects in the library. Models and drawings were kept apart under these names; entries keep the
 * one they have, new ones get the first.
 */
const [MODELS, DRAWINGS] = ['framing', 'piles'] as const;

/** What a list says about a project, stored language-neutral. */
export interface ProjectCounts {
  /** Pieces in 3D, containers not counted. */
  readonly pieces: number;
  readonly piles: number;
  readonly readings: number;
  /** Lines, circles and texts of the drawing. */
  readonly shapes: number;
}

const countsOf = ({ model, design, fieldwork }: Whole): ProjectCounts => ({
  pieces: model.items.filter((i) => i.kind !== 'box').length,
  piles: pilesOf(design.doc).length,
  readings: fieldwork.measurements.filter((m) => m.reading != null).length,
  shapes: design.doc.lines.length + design.doc.elements.filter((e) => !isPile(e)).length,
});

/** The counts in a stored summary; earlier versions wrote a number of pieces, counts of a drawing, or "6 piles · 9 readings". */
export function countsIn(summary: string | undefined): ProjectCounts {
  const none = { pieces: 0, piles: 0, readings: 0, shapes: 0 };
  const words = /^(\d+) piles · (\d+) readings$/.exec(summary ?? '');
  if (words) return { ...none, piles: Number(words[1]), readings: Number(words[2]) };
  try {
    const raw: unknown = JSON.parse(summary ?? '0');
    if (typeof raw === 'number') return { ...none, pieces: raw };
    const given = Object.entries(raw as object).filter(([k, v]) => k in none && typeof v === 'number');
    return { ...none, ...Object.fromEntries(given) };
  } catch {
    return none;
  }
}

const empty = (): FramingModel => emptyModel(startPreset());
const read = (name: string, data: unknown): Whole | null => fromEntry(name, data, empty(), (id) => library.load(id)?.data);

/** Same content, whichever version of the app saved it; how it is looked at does not count. */
export function sameProject(a: unknown, b: unknown): boolean {
  if (sameJson(a, b)) return true;
  const [p, q] = [read('', a), read('', b)];
  return !!p && !!q && sameJson(p, q);
}

/** A new project nobody has done anything with is not worth an entry. */
const isUntouched = (p: Whole): boolean =>
  !p.name && [blank(), example()].some((f) => sameJson(p.fieldwork, f.fieldwork) && sameJson(content(p), content(f)));
/** Backgrounds get new ids each time. */
const content = ({ model, design }: Whole) => {
  const plain = design.backgrounds.map(({ id: _, ...b }) => b);
  return [model.items.length, model.preset, model.site, model.land, design.doc, plain];
};

const isOpen = (id: string) => useProject.getState().id === id;

function put(p: OpenProject): void {
  const tool = library.list(DRAWINGS).some((m) => m.id === p.id) ? DRAWINGS : MODELS;
  const { updatedAt } = library.save({ id: p.id, tool, name: p.name, summary: JSON.stringify(countsOf(p)), data: toEntry(p, p.view) });
  if (isOpen(p.id)) useProject.getState().saved(updatedAt);
}

/**
 * Writes a project to the library. Another tab or an earlier session may have written there since it
 * was read: then one that was only looked at gives way, and of two that were both changed both stay.
 */
function save(p: OpenProject): void {
  if (library.foreign(p.id)) return;
  const there = library.meta(p.id);
  if (!there) {
    // deleted elsewhere; if all was cleared, what is on the screen stays there
    if (p.from && !p.edited) return library.isBegun() ? showNew() : undefined;
    return isUntouched(p) ? undefined : put(p);
  }
  if (there.updatedAt === p.from) return put(p);
  const stored = library.load(p.id);
  if (!stored || (stored.name === p.name && sameProject(stored.data, toEntry(p)))) return put(p);
  if (!p.edited) return void openStored(p.id);
  const copy = { ...p, id: uid('f'), name: i18n.t('project:copyName', { name: p.name || i18n.t('project:untitled') }) };
  put(copy);
  if (isOpen(p.id)) useProject.getState().load({ ...copy, from: library.meta(copy.id)?.updatedAt ?? 0, edited: false });
  useLibrary.setState({ conflict: copy.name });
}
/** Writes the open project to the library, if it changed. False when there is no room. */
export const saveCurrent = (): boolean => writing('library', () => save(useProject.getState()));
/** The page is going away: too late to open something else in it. */
const saveLast = () => void (useProject.getState().edited && saveCurrent());

function show(p: OpenProject): void {
  useProject.getState().load(p);
  useCadEditor.getState().select([]);
  const editor = useEditor.getState();
  editor.setTool('select');
  editor.select([]);
  editor.patch({ ...drawWith(p.model.preset), notes: [] });
}
const showNew = () => show(unsaved(uid('f'), blank()));

// what cannot be saved stays open: the top bar says so

export function startNew(): void {
  if (saveCurrent()) showNew();
}

function openStored(id: string): boolean {
  const stored = library.load(id);
  const whole = stored && read(stored.name, stored.data);
  if (!whole) return false;
  const view = parseProject(stored.data)?.view ?? blankProject().view;
  show({ id, view, ...whole, from: stored.updatedAt, edited: false });
  return true;
}
/** Opens a project of the library; false if its content cannot be read. */
export function openProject(id: string): boolean {
  return !saveCurrent() || openStored(id);
}

/** Opens what comes from a file as a project of its own. */
export function openAsNew(whole: Whole): void {
  if (saveCurrent()) show(unsaved(uid('f'), whole));
}

export function duplicateProject(id: string): void {
  const s = library.load(id);
  if (!s) return;
  const name = i18n.t('project:copyName', { name: s.name });
  library.save({ id: uid('f'), tool: s.tool, name, summary: s.summary, data: s.data });
}
export const removeProject = (id: string) => library.remove(id);

/** Every project, newest first. A drawing that an earlier version kept beside its model is found in the model's entry. */
export function listProjects(): SketchMeta[] {
  const models = library.list(MODELS);
  const taken = new Map<string, number>();
  for (const m of models) {
    const data = library.load<Partial<FramingModel>>(m.id)?.data;
    const sheet = Array.isArray(data?.groups) ? planLinkOf({ groups: data.groups })?.sheet : undefined;
    if (sheet !== undefined) taken.set(sheet, Math.max(m.updatedAt, taken.get(sheet) ?? 0));
  }
  // one changed since, on a device that still keeps them apart, is shown on its own
  const apart = library.list(DRAWINGS).filter((d) => d.updatedAt > (taken.get(d.id) ?? 0));
  return [...models, ...apart].sort((a, b) => b.updatedAt - a.updatedAt);
}

/** The open project's entry changed underneath it (another device): show what is there now. */
function reload(id: string): void {
  if (useProject.getState().id !== id) return;
  if (!library.has(id)) showNew();
  else openStored(id);
}

/** Earlier sessions that are not in the library yet. */
let waiting: readonly OpenProject[] | null = null;
/** Both projects that were open while the drawing and the model were apart go to the library, each once. */
function keepEarlier(): void {
  waiting ??= earlierProjects();
  while (waiting.length) {
    save(waiting[0]!);
    waiting = waiting.slice(1);
  }
  // the open one is in its new place before the old ones go
  useProject.setState((s) => ({ id: s.id }));
  if (!localStorage.getItem(PROJECT_KEY)) return;
  for (const key of [DRAWING_KEY, MODEL_KEY, V1_KEY]) localStorage.removeItem(key);
}

/** Keeps the library copy of the open project up to date, here and in the account. Call once at start-up. */
export function startAutosave(): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const leaveForeign = () => {
    if (library.foreign(useProject.getState().id)) showNew();
  };
  const sync = (tool: string) =>
    registerSync({
      tool,
      same: sameProject,
      flush: saveCurrent,
      onAdopted: reload,
      onKeptBoth: (id, copy) => {
        const open = useProject.getState();
        if (open.id === id) open.load({ ...open, id: copy.id, name: copy.name, from: copy.updatedAt, edited: false });
      },
    });
  // before the first save: it carries the rule for what counts as a change
  const stops = [
    sync(MODELS),
    sync(DRAWINGS),
    registerSync({ tool: TEMPLATE_TOOL }), // the user's drawing presets travel too
    useProject.subscribe((s, prev) => {
      if (s.log === prev.log && s.view === prev.view && s.id === prev.id) return;
      clearTimeout(timer);
      timer = setTimeout(saveCurrent, 400);
    }),
    useAuth.subscribe((s, prev) => s.account?.id !== prev.account?.id && leaveForeign()),
  ];
  writing('earlier projects', keepEarlier);
  leaveForeign();
  saveCurrent();
  window.addEventListener('pagehide', saveLast);
  // another tab wrote to the library
  window.addEventListener('storage', saveCurrent);
  return () => {
    clearTimeout(timer);
    window.removeEventListener('pagehide', saveLast);
    window.removeEventListener('storage', saveCurrent);
    saveCurrent();
    stops.forEach((stop) => stop());
  };
}

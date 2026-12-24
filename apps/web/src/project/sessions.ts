import { DEFAULT_PROTECT, emptyModel, planLinkOf, readModel, versionOf } from '@buildkit/framing';
import { uid } from '@/lib/id';
import { migrateV1, V1_KEY } from '@/tools/drawing/model/migrate';
import { parseProject } from '@/tools/drawing/model/parse';
import { blankProject, newProject, type ProjectData } from '@/tools/drawing/model/project';
import { startPreset } from '@/tools/modeling/model/presets';
import { joined, type Whole } from './language';
import type { OpenProject } from './store';

/**
 * What the app opens with when it has no project open: the sessions of versions that kept the drawing
 * and the model apart, or something to start from.
 */

/** One the library has nothing of yet. */
export const unsaved = (id: string, whole: Whole, view = blankProject().view): OpenProject => ({
  id,
  view,
  ...whole,
  from: 0,
  edited: true,
});

export const DRAWING_KEY = 'buildkit/pile-field/v2';
export const MODEL_KEY = 'buildkit/framing/v1';

/** Puts something that cannot be read where it is not overwritten. */
export function setAside(key: string, content: unknown): void {
  try {
    localStorage.setItem(`${key}/unreadable`, JSON.stringify(content));
  } catch {
    /* storage full or unavailable */
  }
}

/** The browser's storage may be blocked. */
function stored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
/** What earlier versions had stored when it was read. */
const taken = new Map<string, string>();
const take = (key: string): string | null => {
  const raw = stored(key);
  if (raw !== null) taken.set(key, raw);
  return raw;
};
/** Removes what was read from earlier versions, once it is kept elsewhere. What one of them wrote since, in another tab, stays for the next start. */
export function forgetEarlier(): void {
  for (const [key, raw] of taken) if (stored(key) === raw) localStorage.removeItem(key);
  taken.clear();
}
/** The state stored under a key by an earlier version. */
function sessionAt(key: string): Record<string, unknown> | null {
  try {
    const { state } = JSON.parse(take(key) ?? 'null') as { state?: unknown };
    return typeof state === 'object' ? (state as Record<string, unknown> | null) : null;
  } catch {
    return null;
  }
}
const nameIn = (v: unknown): string => (typeof v === 'string' ? v : '');
const idIn = (v: unknown, prefix: string): string => (typeof v === 'string' ? v : uid(prefix));

function earlierDrawing(): { readonly id: string; readonly name: string; readonly data: ProjectData } | null {
  const raw = sessionAt(DRAWING_KEY);
  if (raw) {
    const data = parseProject(raw);
    const sketch = raw.sketch as { id?: unknown; name?: unknown } | undefined;
    if (data) return { id: idIn(sketch?.id, 's'), name: nameIn(sketch?.name), data };
    setAside(DRAWING_KEY, raw);
    return null;
  }
  const first = take(V1_KEY);
  if (first === null) return null;
  const data = migrateV1(first);
  if (!data) setAside(V1_KEY, first);
  return data && { id: uid('s'), name: '', data };
}
function earlierModel() {
  const raw = sessionAt(MODEL_KEY);
  if (!raw) return null;
  try {
    return { id: idIn(raw.id, 'f'), name: nameIn(raw.name), model: readModel(raw.model, versionOf(raw)) };
  } catch {
    setAside(MODEL_KEY, raw);
    return null;
  }
}

/** The project or two that were open when the drawing and the model were still apart; the one last looked at first. Read once: some get their id here. */
export const earlierProjects = (): readonly OpenProject[] => (earlier ??= readEarlier());
let earlier: readonly OpenProject[] | undefined;

function readEarlier(): OpenProject[] {
  const [drawing, model] = [earlierDrawing(), earlierModel()];
  const { view } = newProject();
  const withModel = (m: NonNullable<typeof model>, d: typeof drawing): OpenProject =>
    unsaved(m.id, joined({ name: m.name, model: m.model }, d?.data ?? null), d?.data.view ?? view);
  if (model && drawing && planLinkOf(model.model)?.sheet === drawing.id) return [withModel(model, drawing)];
  const all = [
    ...(drawing ? [unsaved(drawing.id, joined({ name: drawing.name, model: emptyModel(startPreset()) }, drawing.data), drawing.data.view)] : []), // prettier-ignore
    ...(model?.model.items.length ? [withModel(model, null)] : []),
  ];
  return startsIn3d() ? all.reverse() : all;
}

function startsIn3d(): boolean {
  const hash = typeof location === 'undefined' ? '' : location.hash;
  return /^(modeling|framing)/.test(hash.length < 3 ? (stored('buildkit/last-route') ?? '') : hash.slice(2));
}

/** What a new project starts with: its wood gets the usual treatment. Those that are there already are asked first. */
const start = () => ({ ...emptyModel(startPreset()), protect: DEFAULT_PROTECT });
/** The very first drawing is an example, a 20′ container on piles; in 3D the site is empty. */
export const example = (): Whole => joined({ name: '', model: start() }, newProject());
export const blank = (): Whole => joined({ name: '', model: start() }, null);

export const firstProject = (): OpenProject => earlierProjects()[0] ?? unsaved(uid('f'), startsIn3d() ? blank() : example());

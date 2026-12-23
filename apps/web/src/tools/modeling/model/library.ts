import { emptyModel, readModel, type FramingModel } from '@buildkit/framing';
import { useAuth } from '@/app/backend/auth';
import { library, registerSync } from '@/app/sketches';
import i18n from '@/i18n';
import { uid } from '@/lib/id';
import { sameJson } from '@/lib/same';
import { drawWith, useEditor } from './editor';
import { startPreset } from './presets';
import { useFraming } from './store';

/** Library tool id of 3D projects: the first name of the tool, so that earlier ones are still found. */
export const TOOL_ID = 'framing';

/** A stored model checked field by field, or null when it cannot be trusted. */
export function parseStored(raw: unknown): FramingModel | null {
  try {
    return readModel(raw);
  } catch {
    return null;
  }
}

/** Same content, whichever version of the app saved it. */
export function sameModel(a: unknown, b: unknown): boolean {
  const [p, q] = [parseStored(a), parseStored(b)];
  return !!p && !!q && sameJson(p, q);
}

/** Writes the current project to the library; an empty new one is not worth an entry. */
export function saveCurrent(): void {
  const { id, name, model } = useFraming.getState();
  if (library.foreign(id) || (!library.has(id) && !model.items.length)) return;
  // the number of pieces, language-neutral; worded where it is shown
  const pieces = model.items.filter((i) => i.kind !== 'box').length;
  library.save({ id, tool: TOOL_ID, name, summary: String(pieces), data: model });
}

function show(id: string, name: string, model: FramingModel): void {
  useFraming.getState().load({ id, name, model });
  useEditor.getState().setTool('select');
  useEditor.getState().select([]);
  useEditor.getState().patch(drawWith(model.preset));
}

const showNew = () => show(uid('f'), '', emptyModel(startPreset()));

export function startNew(): void {
  saveCurrent();
  showNew();
}

/** Opens a saved project; false if its content cannot be read. */
export function openProject(id: string): boolean {
  saveCurrent();
  const stored = library.load(id);
  const model = parseStored(stored?.data);
  if (!stored || !model) return false;
  show(stored.id, stored.name, model);
  return true;
}

/** Opens a project from a file as one of its own. */
export function openAsNew(name: string, model: FramingModel): void {
  saveCurrent();
  show(uid('f'), name, model);
}

export function duplicateProject(id: string): void {
  const s = library.load(id);
  if (s)
    library.save({
      id: uid('f'),
      tool: TOOL_ID,
      name: i18n.t('project:sketch.copyName', { name: s.name }),
      summary: s.summary,
      data: s.data,
    });
}

export const listProjects = () => library.list(TOOL_ID);
export const removeProject = (id: string) => library.remove(id);

/** The open project's entry changed underneath it (another device): show what is there now. */
function reload(id: string): void {
  if (useFraming.getState().id !== id) return;
  const stored = library.load(id);
  if (!stored) return showNew();
  const model = parseStored(stored.data);
  if (model) show(id, stored.name, model);
}

/** Keeps the library copy of the open project up to date, here and in the account, while the tool is open. */
export function startAutosave(): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const save = () => {
    try {
      saveCurrent();
    } catch (e) {
      console.warn('framing autosave:', e); // storage full or blocked: the project stays open
    }
  };
  const leaveForeign = () => {
    if (library.foreign(useFraming.getState().id)) showNew();
  };
  const stops = [
    registerSync({
      tool: TOOL_ID,
      same: sameModel,
      flush: save,
      onAdopted: reload,
      onKeptBoth: (id, copy) => {
        if (useFraming.getState().id === id) useFraming.setState({ id: copy.id, name: copy.name });
      },
    }),
    useFraming.subscribe((s, prev) => {
      if (s.model === prev.model && s.name === prev.name) return;
      clearTimeout(timer);
      timer = setTimeout(save, 600);
    }),
    useAuth.subscribe((s, prev) => s.account?.id !== prev.account?.id && leaveForeign()),
  ];
  leaveForeign();
  window.addEventListener('pagehide', save);
  return () => {
    clearTimeout(timer);
    window.removeEventListener('pagehide', save);
    save();
    stops.forEach((stop) => stop());
  };
}

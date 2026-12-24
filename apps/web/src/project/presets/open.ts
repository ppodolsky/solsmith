import { create } from 'zustand';
import { presetOf, roundLength, takeObjects, writeObjects, type Answers, type Kit, type Preset, type Recipe } from '@buildkit/framing';
import { useCadEditor } from '@/cad';
import { useEditor } from '@/tools/modeling/model/editor';
import { tryOnProject } from '../assistant';
import { act } from '../language';
import { useProject } from '../store';
import { type View } from './built-in';
import { kitOf, takeDrawing } from './drawing';
import { clearing, type Trial } from './run';

/** Which dialog about presets is open; the card shows it, whoever asked for it. */
export type Open =
  | { readonly do: 'make'; readonly id: string }
  /** Something a generator made, with other answers. */
  | { readonly do: 'remake'; readonly recipe: Recipe }
  /** A generator to change, or a new one. */
  | { readonly do: 'write'; readonly preset?: Preset; readonly isOwn?: boolean }
  | { readonly do: 'keep'; readonly kit: Kit; readonly name: string }
  | { readonly do: 'rename'; readonly id: string; readonly name: string };
export const usePresetDialog = create<{ readonly open: Open | null; show: (open: Open | null) => void }>()((set) => ({
  open: null,
  show: (open) => set({ open }),
}));

/** What a preset of what is on the screen would keep: what is selected, or all of it; null when there is nothing. */
export function kitHere(view: View, selected: boolean): Kit | null {
  const { model, design } = useProject.getState();
  if (view === '3d') {
    const ids = selected ? useEditor.getState().selection : model.items.map((i) => i.id);
    const kit = takeObjects(model, new Set(ids));
    return kit.items.length ? kit : null;
  }
  const lines = new Map(design.doc.lines.map((l) => [l.id, [l.a, l.b]]));
  const points = useCadEditor.getState().selection.flatMap((r) => (r.kind === 'point' ? [r.id] : (lines.get(r.id) ?? [])));
  const kept = takeDrawing(design, selected ? new Set(points) : undefined);
  return kept && kitOf(kept);
}

/** Puts in what was kept; `instead`: in place of the drawing. */
export function putObjectsIn(kit: Kit, instead = false): void {
  const s = useProject.getState();
  const before = instead ? [clearing(s)] : [];
  const ids = s.do([...before, act('put', writeObjects(kit))]).at(-1);
  arrived(ids as readonly string[]);
}
export interface Making {
  /** In place of what is drawn. */
  readonly instead?: boolean;
  /** What it is called. */
  readonly name?: string;
  /** What it made before, to be made again. */
  readonly again?: Recipe | undefined;
  /** Without what was changed by hand in that. */
  readonly isDropped?: boolean;
}
/** What a generator would make with these answers. A drawing from above is in millimetres for everybody. */
export function tryAnswers(source: string, answers: Answers, view: View, { instead = false, again }: Making = {}): Promise<Trial> {
  const { model, design } = useProject.getState();
  const { units } = presetOf(model.preset);
  const how = {
    answers,
    before: instead ? [clearing({ design })] : [],
    ...(view === '3d' && { round: (mm: number) => roundLength(mm, units) }),
  };
  return tryOnProject(source, how, again);
}
/**
 * Makes it, as one step; tells what is wrong, if anything. With a name it is one thing in 3D, which can
 * be made again with other answers; what is only drawn is not.
 */
export async function make(source: string, answers: Answers, view: View, how: Making = {}): Promise<Trial> {
  let trial = await tryAnswers(source, answers, view, how);
  const { name, again, isDropped } = how;
  if (!trial.error && trial.commands.length && (again || (name && view === '3d' && !trial.made.shapes))) {
    const said = JSON.stringify(Object.fromEntries(trial.questions.map((q) => [q.label, q.value])));
    trial = await tryOnProject(
      again
        ? `remake(${JSON.stringify(again.id)}, ${said}, ${JSON.stringify(isDropped ? { edits: 'drop' } : {})})`
        : `make(${JSON.stringify(name)}, ${said}, ${JSON.stringify({ script: source })})`,
    );
  }
  if (!trial.error && trial.commands.length) {
    useProject.getState().do(trial.commands);
    // what was made again has the names it had
    const { things = trial.ids } = (trial.answer ?? {}) as { readonly things?: readonly string[] };
    arrived(again ? things : trial.ids);
  }
  return trial;
}
/** What was just put in is shown, and selected where it can be moved from there. */
function arrived(ids: readonly string[]): void {
  useEditor.getState().select(ids);
  useProject.setState((s) => ({ seen: s.seen + 1 }));
  useCadEditor.getState().restart();
}
export const clearDrawing = (): void => {
  useProject.getState().do([clearing(useProject.getState())]);
  useCadEditor.getState().restart();
};

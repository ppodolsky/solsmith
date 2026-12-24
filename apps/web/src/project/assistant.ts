import { useEffect } from 'react';
import { writeScript, type Command, type Json } from '@buildkit/script';
import { projectManual, without } from './language';
import type { Recipe } from '@buildkit/framing';
import { tryScript, type Trial, type Trying } from './presets/run';
import { history, redo, undo, useProject } from './store';

export interface RanScript {
  /** Of its last line. */
  readonly answer: Json;
  /** What it did, one command to a line. */
  readonly did: string;
}

type Selection = () => readonly string[];
const NOTHING: Selection = () => [];
let selected = NOTHING;
/** Says where scripts find what is selected: in the view that is open. */
export const selectedIn = (view: Selection = NOTHING): void => void (selected = view);

/** What a script would do to the open project now, or to what is left of it without something it made before. */
export function tryOnProject(source: string, how: Omit<Trying, 'step' | 'selected'> = {}, again?: Recipe): Promise<Trial> {
  const { log } = useProject.getState();
  const now = history.at(log);
  return tryScript(source, again ? without(now, again) : now, { ...how, step: log.first + log.at, selected: () => selected() });
}

/** Runs a script on the open project as one step of its history; throws a `ScriptError`. */
export async function runOnProject(source: string): Promise<RanScript> {
  const { commands, answer, error } = await tryOnProject(source);
  if (error) throw error;
  if (commands.length) useProject.getState().do(commands);
  return { answer, did: writeScript(commands) };
}

/** What has been done so far, as a script. */
export function historyScript(): string {
  const { log } = useProject.getState();
  const commands = log.steps.slice(0, log.at).flatMap((s): readonly Command[] => s.commands);
  return writeScript(commands);
}

const SELECTED =
  "selected(): ids of what is selected on the screen\n  move(selected(), [0, 0, 100])\npresets(): names of what make() can make, of the app and the user's own\n  presets().map((p) => p.name)";
export const manualText = (): string => `${projectManual()}\n${SELECTED}`;

const ASSISTANT = { run: runOnProject, help: manualText, history: historyScript, undo, redo };
declare global {
  interface Window {
    /** For an assistant that works in the page: `await solsmith.run('…')`, `solsmith.help()`. */
    solsmith?: typeof ASSISTANT;
  }
}

/** Opens the project to scripts from the page while a view is open; `selection` gives what is selected there. */
export function useAssistant(selection: Selection): void {
  useEffect(() => {
    selectedIn(selection);
    window.solsmith = ASSISTANT;
    return () => {
      selectedIn();
      delete window.solsmith;
    };
  }, [selection]);
}

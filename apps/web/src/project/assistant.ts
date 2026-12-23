import { useEffect } from 'react';
import { writeScript, type Command, type Json } from '@buildkit/script';
import { LANGUAGE, projectManual } from './language';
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

/** Runs a script on the open project as one step of its history; throws a `ScriptError`. */
export async function runOnProject(source: string): Promise<RanScript> {
  const { runScript } = await import('@buildkit/script/run');
  const { log, do: perform } = useProject.getState();
  const { commands, value } = runScript(source, history.at(log), LANGUAGE, {
    step: log.first + log.at,
    queries: { selected: () => selected() },
  });
  if (commands.length) perform(commands);
  return { answer: value, did: writeScript(commands) };
}

/** What has been done so far, as a script. */
export function historyScript(): string {
  const { log } = useProject.getState();
  const commands = log.steps.slice(0, log.at).flatMap((s): readonly Command[] => s.commands);
  return writeScript(commands);
}

const SELECTED = 'selected(): ids of what is selected on the screen\n  move(selected(), [0, 0, 100])';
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

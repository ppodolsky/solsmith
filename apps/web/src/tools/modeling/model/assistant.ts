import { BUILDING, buildingManual } from '@buildkit/framing';
import { writeScript, type Command, type Json } from '@buildkit/script';
import { useEditor } from './editor';
import { history, redo, undo, useFraming } from './store';

export interface RanScript {
  /** Of its last line. */
  readonly answer: Json;
  /** What it did, one command to a line. */
  readonly did: string;
}

/** Runs a script on the open project as one step of its history; throws a `ScriptError`. */
export async function runOnProject(source: string): Promise<RanScript> {
  const { runScript } = await import('@buildkit/script/run');
  const { log, do: act } = useFraming.getState();
  const { commands, value } = runScript(source, history.at(log), BUILDING, {
    step: log.first + log.at,
    queries: { selected: () => useEditor.getState().selection },
  });
  if (commands.length) act(commands);
  return { answer: value, did: writeScript(commands) };
}

/** What has been done so far, as a script. */
export function historyScript(): string {
  const { log } = useFraming.getState();
  const commands = log.steps.slice(0, log.at).flatMap((s): readonly Command[] => s.commands);
  return writeScript(commands);
}

const SELECTED = 'selected(): ids of what is selected on the screen\n  move(selected(), [0, 0, 100])';
export const manualText = (): string => `${buildingManual()}\n${SELECTED}`;

/** The same for an assistant that works in the page: `await solsmith.run('…')`, `solsmith.help()`. */
export const ASSISTANT = { run: runOnProject, help: manualText, history: historyScript, undo, redo };
declare global {
  interface Window {
    solsmith?: typeof ASSISTANT;
  }
}

import { command, type Command } from '@buildkit/script';
import { BUILD } from './build';
import { CHANGE } from './change';
import { PROJECT } from './project';

export const VERBS = { ...BUILD, ...CHANGE, ...PROJECT } as const;

export type VerbName = keyof typeof VERBS;
/** A command of this language. */
export const act = (verb: VerbName, ...args: readonly unknown[]): Command => command(verb, ...args);

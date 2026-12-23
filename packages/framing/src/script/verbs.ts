import { command, type Command } from '@buildkit/script';
import { BUILD } from './build';
import { CHANGE } from './change';
import { GROUND } from './ground';
import { PROJECT } from './project';
import { WARMTH } from './warmth';

export const VERBS = { ...BUILD, ...CHANGE, ...GROUND, ...PROJECT, ...WARMTH } as const;

export type VerbName = keyof typeof VERBS;
/** A command of this language. */
export const act = (verb: VerbName, ...args: readonly unknown[]): Command => command(verb, ...args);

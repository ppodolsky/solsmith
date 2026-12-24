import { command, type Command } from '@buildkit/script';
import { BUILD } from './build';
import { CHANGE } from './change';
import { CHEAPEN } from './cheapen';
import { DUCTING } from './ducts';
import { GROUND } from './ground';
import { OBJECTS } from './objects';
import { PROJECT } from './project';
import { PROTECT } from './protect';
import { WARMTH } from './warmth';

export const VERBS = { ...BUILD, ...CHANGE, ...CHEAPEN, ...OBJECTS, ...GROUND, ...PROJECT, ...WARMTH, ...DUCTING, ...PROTECT } as const;

export type VerbName = keyof typeof VERBS | 'make';
/** A command of this language. */
export const act = (verb: VerbName, ...args: readonly unknown[]): Command => command(verb, ...args);

import { Ids, perform, type Command } from '@buildkit/script';
import { faults, holds, wishAgain, worked, type Choice, type Design } from '../design';
import { Measure, problemsOf } from '../design/measure';
import type { Problem } from '../design/plan';
import type { FramingModel, Made } from '../model/model';
import { offered } from '../model/swap';
import { changedByHand } from './made';
import { act } from './verbs';
import { autoOf, sayDesign } from './worked';
import { finder } from './read';
import { BUILDING } from './index';
import type { Project } from './state';

/** Something worked out again. */
export interface Mended {
  readonly id: string;
  readonly design: Design<Choice>;
}
/** What makes some things hold in the cheapest way: one command for each, and what came out. */
export interface Mending {
  readonly commands: readonly Command[];
  readonly made: readonly Mended[];
}

/** What stands on something else comes after it, but piles, which bear all of it; a terrace goes round whatever is there. */
const ORDER: readonly Made['by'][] = ['house', 'roof', 'piles', 'terrace'];

/**
 * Works things out again one after another, each with those before it in their new sizes: what
 * `remake(name, {})` does, but in small steps, so that a page does not stop for it.
 */
export function* mended(p: Project, ids: readonly string[]): Generator<void, Mending, void> {
  let now = p;
  const commands: Command[] = [];
  const made: Mended[] = [];
  const all = p.model.groups.filter((g) => ids.includes(g.id) && g.made && ORDER.includes(g.made.by));
  for (const { id } of all.sort((a, b) => ORDER.indexOf(a.made!.by) - ORDER.indexOf(b.made!.by))) {
    const group = now.model.groups.find((g) => g.id === id)!;
    const wish = wishAgain(now.model, { id, made: group.made! });
    const found = yield* worked(wish, now.model, finder(now.model));
    if (!found?.best) continue;
    const sizes = sayDesign(wish.choice, found.best, wish.auto);
    const done = (command: Command) => perform(BUILDING, now, command, new Ids(0)).state.model;
    let command = act('remake', id, sizes);
    let model = done(command);
    // a rafter that somebody took out may be all that is wrong with it
    if (changedByHand(now.model, id) && !isSoundIn(model, id) && isMended({ made: [{ id, design: found.best }] })) {
      command = act('remake', id, { ...sizes, edits: 'drop' });
      model = done(command);
    }
    now = { ...now, model };
    commands.push(command);
    made.push({ id, design: found.best });
  }
  return { commands, made };
}

/** Commands with what they made too weak worked out again after them. */
export interface Settled extends Mending {
  /** Whether all that was too weak, and all that is new, holds then. */
  readonly isSound: boolean;
}

/**
 * These commands, and after them others for what they made too weak: a house with more insulation weighs
 * more, and a terrace leans on the posts of a roof. Sizes that still do stay as they are, and so do
 * those that somebody chose.
 */
export function* settled(p: Project, commands: readonly Command[]): Generator<void, Settled, void> {
  const after = (from: Project, list: readonly Command[]) => list.reduce((now, c) => perform(BUILDING, now, c, new Ids(0)).state, from);
  const next = after(p, commands);
  const weak: string[] = [];
  for (const { id, made } of next.model.groups) {
    if (!made || !autoOf(made).length || !p.model.groups.some((g) => g.id === id && g.made)) continue;
    yield;
    if (faults(ownProblems(next.model, id)) > faults(ownProblems(p.model, id))) weak.push(id);
  }
  if (!weak.length) return { commands, made: [], isSound: true };
  const mending = yield* mended(next, weak);
  const { model } = after(next, mending.commands);
  const fresh = next.model.groups.filter((g) => !p.model.groups.some((x) => x.id === g.id));
  const isSound = mending.made.length === weak.length && isMended(mending) && fresh.every((g) => isSoundIn(model, g.id));
  return { ...mending, commands: [...commands, ...mending.commands], isSound };
}

/** Whether a thing holds as it is there, with what was changed in it by hand. */
const isSoundIn = (model: FramingModel, id: string): boolean => holds({ problems: ownProblems(model, id) });
function ownProblems(model: FramingModel, id: string): readonly Problem[] {
  const own = model.items.filter((i) => i.group === id);
  const others = model.items.filter((i) => i.group !== id);
  const trial = new Measure({ ...model, items: others }, finder(model), offered(model)).tried(own);
  return problemsOf(trial, own).filter(isItsOwn);
}
const isItsOwn = (x: Problem) => x.code !== 'part' || x.isOwn;

/** Whether nothing about the things themselves is too weak; what they stand on may still be. */
export const isMended = ({ made }: Pick<Mending, 'made'>): boolean =>
  made.length > 0 && made.every(({ design }) => holds({ problems: design.problems.filter(isItsOwn) }));

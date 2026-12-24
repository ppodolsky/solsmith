import { Ids, perform, type Command } from '@buildkit/script';
import { holds, wishAgain, worked, type Choice, type Design } from '../design';
import type { Made } from '../model/model';
import { act } from './verbs';
import { sayDesign } from './cheapest';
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

/** What stands on something else comes after it, but piles, which bear all of it. */
const ORDER: readonly Made['by'][] = ['house', 'roof', 'piles'];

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
    const command = act('remake', id, sayDesign(wish.choice, found.best, wish.auto));
    now = { ...now, model: perform(BUILDING, now, command, new Ids(0)).state.model };
    commands.push(command);
    made.push({ id, design: found.best });
  }
  return { commands, made };
}

/** Whether nothing about the things themselves is too weak; what they stand on may still be. */
export const isMended = ({ made }: Mending): boolean =>
  made.length > 0 && made.every(({ design }) => holds({ problems: design.problems.filter((x) => x.code !== 'part' || x.isOwn) }));

import { useEffect, useState } from 'react';
import { FREE, freeOf, hasLoads, worked, type Choice, type Design, type FramingModel, type Made, type RoofBase } from '@buildkit/framing';
import { inTurns } from '@/lib/turns';
import { findIn } from '@/project/store';

/** Where something is worked out: the model it goes into, what it goes on, and what it takes the place of. */
export interface Around {
  readonly model: FramingModel;
  readonly base?: RoofBase;
  readonly instead?: string;
}

interface Found {
  readonly key: string;
  readonly model: FramingModel;
  /** Null when it cannot be put together, or nothing says what loads it. */
  readonly best: Design<Choice> | null;
}

export interface WorkedOut<S> {
  /** What was chosen, with what came out in place of what is worked out. */
  readonly shown: S;
  /** Fields that are worked out. */
  readonly auto: readonly string[];
  /** Whether there are loads to work them out for. */
  readonly canWork: boolean;
  readonly isWorking: boolean;
  /** What it came to; undefined until it is there. */
  readonly best: Design<Choice> | null | undefined;
  /** Which fields are to be worked out from now on. */
  setAuto(auto: readonly string[]): void;
  /** What a command has to say beside the choices of the user, so that it does not work anything out itself. */
  readonly said: Choice;
}

/** Typing goes on for a moment before all is worked out again. */
const PAUSE = 200; // ms

/**
 * Works out the sizes that nobody has chosen while a dialog is open. `around`: null when it is not
 * known yet, or nothing about it can be worked out; `start`: fields that are open at first;
 * `made`: the thing that is made again.
 */
export function useWorkedOut<S extends object>(
  by: Made['by'],
  spec: S,
  around: Around | null,
  start: readonly string[] = FREE[by],
  made?: Made,
): WorkedOut<S> {
  const [asked, setAsked] = useState(start);
  const [found, setFound] = useState<Found | null>(null);
  const canWork = !!around && hasLoads(around.model);
  const choice = spec as Choice;
  // of what the others are about, there is nothing in it
  const free = freeOf(by, choice);
  const auto = asked.filter((f) => free.includes(f));
  const setAuto = (next: readonly string[]) => setAsked([...next, ...asked.filter((f) => !free.includes(f) && !next.includes(f))]);
  const key = canWork && auto.length ? JSON.stringify([by, choice, auto, around.base?.key, around.instead]) : null;
  const model = around?.model;
  useEffect(() => {
    if (!key || !around) return;
    let isOver = false;
    const work = async () => {
      const { model, base, instead } = around;
      const wish = { by, choice, auto, ...(base && { base }), ...(instead && { instead }) };
      const out = await inTurns(worked(wish, model, findIn(model)), () => isOver);
      if (!isOver) setFound({ key, model, best: out?.best ?? null });
    };
    const timer = setTimeout(() => void work(), found ? PAUSE : 0);
    return () => {
      isOver = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` and `model` say all that matters of the rest
  }, [key, model]);

  const now = key && found?.key === key && found.model === model ? found : null;
  const best = now?.best;
  const shown = best ? ({ ...best.choice } as unknown as S) : spec;
  const values = Object.fromEntries(auto.map((f) => [f, (shown as Choice)[f]]));
  const isLess = choice.safety == null && made?.with.safety != null;
  const said = { ...values, auto, ...(isLess && { safety: null }) };
  return { shown, auto, canWork, isWorking: !!key && !now, best, setAuto, said };
}

/** Without fields that somebody has just chosen. */
export const without = (auto: readonly string[], patch: object): readonly string[] => auto.filter((f) => !(f in patch));
/** The worked out part of a design, for somebody who takes it as it is. */
export const pickFree = (choice: Choice, auto: readonly string[]): Choice => Object.fromEntries(auto.map((f) => [f, choice[f]]));
/** Fields that were worked out for something that is there. */
export const autoOf = (made: Made | undefined): readonly string[] => (made?.with.auto as readonly string[] | undefined) ?? [];
/** With the margin of safety that is asked for a thing itself; without, that of the project counts. */
export interface Safe {
  readonly safety?: number | undefined;
}
/** What was chosen for it, without the words about how. */
export function choiceOf<S extends object>(made: Made): S {
  const { on: _on, under: _under, auto: _auto, ...choice } = made.with;
  return choice as unknown as S;
}

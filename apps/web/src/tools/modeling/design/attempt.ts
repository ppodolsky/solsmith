import { useTranslation } from 'react-i18next';
import { LIMITS, SpecError, type FramingModel, type Note } from '@buildkit/framing';
import { ScriptError, type Command } from '@buildkit/script';
import { useUnits } from '../model/derived';
import { useTitleOf } from './selection';
import { history, useProject } from '@/project/store';

/** What a command that makes a roof, a house or piles says when it is done. */
export interface MadeAs {
  readonly id: string;
  readonly notes: readonly Note[];
}
/** The same or null, the model as it would be then, and what is wrong in a sentence. */
export interface Trial {
  readonly made: MadeAs | null;
  readonly model: FramingModel | null;
  readonly error: string | null;
}

let last: { key: string; log: unknown; trial: Trial } | null = null;

/** Tries commands without doing them; the last one makes something. The same ones are not tried twice in a row. */
export function useTrial() {
  const { t } = useTranslation('framing');
  const u = useUnits();
  const title = useTitleOf();
  /** What is in the way: a wall is that of its house. */
  const nameOf = (id: string | undefined): string => {
    const { items, groups } = useProject.getState().model;
    const item = items.find((i) => i.id === id);
    return item ? (groups.find((g) => g.id === item.group)?.name ?? title([item])) : '';
  };
  const attempt = (commands: readonly Command[]): Trial => {
    try {
      const { values, state } = history.do(useProject.getState().log, commands);
      return { made: values.at(-1) as unknown as MadeAs, model: state.model, error: null };
    } catch (e) {
      if (!(e instanceof ScriptError)) throw e;
      const why = e.cause;
      const failed = { made: null, model: null };
      if (!(why instanceof SpecError)) return { ...failed, error: t('specError.other') };
      const key = `specError.${why.code}${why.code === 'terraceBlocked' && !why.about ? 'By' : ''}` as 'specError.pitch';
      const [least, most] = LIMITS[why.code as keyof typeof LIMITS] ?? [0, 0];
      return {
        ...failed,
        error: t(key, {
          value: u.len(Math.max(0, why.value ?? 0)),
          least: u.atLeast(least),
          most: u.atMost(most),
          name: nameOf(why.about),
        }),
      };
    }
  };
  return (...commands: readonly Command[]): Trial => {
    const { log } = useProject.getState();
    const key = JSON.stringify([t('mm'), commands]);
    if (last?.key !== key || last.log !== log) last = { key, log, trial: attempt(commands) };
    return last.trial;
  };
}

import { useTranslation } from 'react-i18next';
import { SpecError, type Note } from '@buildkit/framing';
import { ScriptError, type Command } from '@buildkit/script';
import { useUnits } from '../model/derived';
import { history, useProject } from '@/project/store';

/** What a command that makes a roof, a house or piles says when it is done. */
export interface MadeAs {
  readonly id: string;
  readonly notes: readonly Note[];
}
/** The same or null, and what is wrong in a sentence. */
export interface Trial {
  readonly made: MadeAs | null;
  readonly error: string | null;
}

/** Tries a command without doing it. */
export function useTrial() {
  const { t } = useTranslation('framing');
  const u = useUnits();
  return (command: Command): Trial => {
    try {
      const [made] = history.do(useProject.getState().log, [command]).values;
      return { made: made as unknown as MadeAs, error: null };
    } catch (e) {
      if (!(e instanceof ScriptError)) throw e;
      const why = e.cause;
      if (!(why instanceof SpecError)) return { made: null, error: t('specError.other') };
      const key = `specError.${why.code}` as 'specError.pitch';
      return { made: null, error: t(key, { value: u.len(Math.max(0, why.value ?? 0)) }) };
    }
  };
}

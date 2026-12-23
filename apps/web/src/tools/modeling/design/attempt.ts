import { useTranslation } from 'react-i18next';
import { SpecError } from '@buildkit/framing';
import { useUnits } from '../model/derived';

/** Runs a generator; what is wrong with its input comes back as a sentence. */
export function useAttempt() {
  const { t } = useTranslation('framing');
  const u = useUnits();
  return <T>(make: () => T): { value: T; error: null } | { value: null; error: string } => {
    try {
      return { value: make(), error: null };
    } catch (e) {
      if (!(e instanceof SpecError)) throw e;
      const key = `specError.${e.code}` as 'specError.pitch';
      return { value: null, error: t(key, { value: u.len(Math.max(0, e.value ?? 0)) }) };
    }
  };
}

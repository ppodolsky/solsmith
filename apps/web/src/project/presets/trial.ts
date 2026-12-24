import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Answers } from '@buildkit/framing';
import { misfit } from '@/i18n/presets';
import { useProject } from '../store';
import type { View } from './built-in';
import { tryAnswers } from './open';
import type { Counts, Trial } from './run';

/** Typing goes on for a moment before the script is run again. */
const PAUSE = 200; // ms

/** What a script would do with these answers, once there is something to say about it. */
export function useScriptTrial(source: string, answers: Answers, view: View): Trial | null {
  const log = useProject((s) => s.log);
  const [trial, setTrial] = useState<Trial | null>(null);
  useEffect(() => {
    let isOver = false;
    const timer = setTimeout(() => void tryAnswers(source, answers, view).then((t) => isOver || setTrial(t)), trial ? PAUSE : 0);
    return () => {
      isOver = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `trial` only says that this is not the first
  }, [source, answers, view, log]);
  return trial;
}

/** What is wrong with a script, with its line where that helps. */
export function useFault(): (trial: Trial | null, lines: boolean) => string | null {
  const { t } = useTranslation('project');
  return (trial, lines) => {
    if (!trial?.error) return null;
    const { line, message } = trial.error;
    const said = misfit(message);
    return lines && line !== undefined ? t('history.line', { line: String(line), error: said }) : said;
  };
}

/** "24 parts, 6 piles" */
export function useCounted(): (made: Counts) => string {
  const { t } = useTranslation('project');
  return (made) =>
    (['pieces', 'piles', 'containers', 'shapes'] as const)
      .filter((k) => made[k])
      .map((k) => t(`count.${k}`, { count: made[k] }))
      .join(', ');
}

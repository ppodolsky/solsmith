import { Loader2, Wrench } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { Verdict } from '@buildkit/framing';
import { Button } from '@/components/ui/button';
import { useProject } from '@/project/store';
import { useMoney, useProblem } from '../design/said';
import { failing, useCheaper, useMend } from './mending';

/** Under a verdict: one button that makes it hold, or a word when less would do. */
export function Mend({ v, ids }: { v: Verdict; ids: readonly string[] }) {
  const { t } = useTranslation('framing');
  const model = useProject((s) => s.model);
  const money = useMoney();
  const problem = useProblem();
  const weak = v.state === 'no' ? failing(model, v) : [];
  const { state, left, mend } = useMend(weak);
  const cheaper = useCheaper(new Set([...ids, ...v.parts.map((p) => p.id)]), v.state === 'go');
  if (cheaper)
    return (
      <div role="note" className="flex flex-wrap items-center justify-between gap-2 text-sm">
        {t('worked.cheaper', { value: money(cheaper.less) })}
        <Button variant="outline" size="sm" onClick={() => useProject.getState().do(cheaper.mending.commands)}>
          {t('worked.again')}
        </Button>
      </div>
    );
  if (!weak.length) return null;
  if (state === 'cannot') {
    const problems = left?.made.flatMap(({ design }) => design.problems.filter((p) => p.code !== 'part' || p.isOwn)) ?? [];
    return (
      <p role="alert" className="text-sm">
        <span className="font-medium">{t('worked.cannot')}</span> {problems.length > 0 && problem(problems)}
      </p>
    );
  }
  return (
    <Button className="h-auto min-h-9 max-w-full whitespace-normal" disabled={state === 'working'} onClick={mend}>
      {state === 'working' ? <Loader2 className="animate-spin" /> : <Wrench />} {t(state === 'working' ? 'worked.mending' : 'worked.mend')}
    </Button>
  );
}

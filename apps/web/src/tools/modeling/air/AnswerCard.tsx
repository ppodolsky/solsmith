import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { act, type AirFault, type AirReport } from '@buildkit/framing';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { doing, useProject } from '@/project/store';
import { useTrial } from '../design/attempt';
import { HouseDialog } from '../design/HouseDialog';
import { VERDICT_LOOK } from '../loads/VerdictBlock';
import { useUnits, type ProjectUnits } from '../model/derived';

const LINK = 'font-medium underline underline-offset-2';

/** Whether there is enough fresh air, what is wrong, and the one thing to do about it. */
export function AnswerCard({ r, show }: { r: AirReport; show: (ids: readonly string[]) => void }) {
  const { t } = useTranslation('air');
  const u = useUnits();
  const isGood = r.ok && !r.faults.length;
  const { Icon, text, box } = VERDICT_LOOK[!r.ok ? 'no' : isGood ? 'go' : 'unclear'];
  const isFans = r.drawn === 'fans' || r.drawn === 'recuperator';
  const title = r.isBox ? t(r.ok ? 'answer.box' : 'answer.boxBare') : t(r.ok ? 'answer.ok' : 'answer.bad', { is: u.flow(r.has) });
  const hint = r.isBox
    ? t('answer.boxHint')
    : t(isFans && r.boost > r.need * 1.02 ? 'answer.boost' : 'answer.need', { need: u.flow(r.need), boost: u.flow(r.boost) });
  return (
    <div role="status" className={cn('flex gap-3 rounded-lg border px-4 py-3', box)}>
      <Icon className={cn('mt-0.5 size-6 shrink-0', text)} />
      <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 space-y-1">
          <p className="text-base font-semibold">{title}</p>
          <p className="text-sm">
            {hint} {!r.isBox && r.drawn === 'none' && t('answer.bare')}
          </p>
          {r.faults.map((f) => (
            <p key={`${f.code} ${f.least}`} className="text-sm">
              {t(`fault.${f.code}`, { count: f.is, ...faultNumbers(f, u) })}{' '}
              {f.ids && (
                <button type="button" className={LINK} onClick={() => show(f.ids!)}>
                  {t('show')}
                </button>
              )}
            </p>
          ))}
        </div>
        <Remedy r={r} />
      </div>
    </div>
  );
}

function faultNumbers({ code, is, least = 0 }: AirFault, u: ProjectUnits): { readonly is: string; readonly least: string } {
  const by = {
    weak: u.flow,
    uneven: u.flow,
    sucks: u.draught,
    heavy: u.draught,
    fast: u.speed,
    hoods: u.len,
    low: u.len,
    loose: String,
    holes: String,
  }[code];
  return { is: by(is), least: by(least) };
}

/** Lays what is missing; what is there is laid anew when that makes a difference. */
function Remedy({ r }: { r: AirReport }) {
  const { t } = useTranslation('air');
  const attempt = useTrial();
  const groups = useProject((s) => s.model.groups);
  const isBare = r.drawn === 'none';
  if (!isBare && (!r.group || (r.ok && !r.faults.length))) return null;
  const said = { on: r.key, ...(!isBare && !r.isBox && { kind: r.drawn }) };
  const trial = attempt(act('ducts', said));
  const madeOf = (all: typeof groups | undefined) => JSON.stringify(all?.find((g) => g.id === r.group)?.made);
  if (!isBare && madeOf(trial.model?.groups) === madeOf(groups)) return null;
  if (trial.error) return <p className="text-sm text-err">{trial.error}</p>;
  return <Button onClick={() => doing.now('ducts', said)}>{t(!isBare ? 'do.again' : r.isBox ? 'do.grilles' : 'do.lay')}</Button>;
}

/** Nothing to air yet. */
export function NoHouse() {
  const { t } = useTranslation('air');
  const [adding, setAdding] = useState(false);
  return (
    <div className="space-y-3 p-6 text-center">
      <p className="text-sm text-muted-foreground">{t('none.text')}</p>
      <Button onClick={() => setAdding(true)}>{t('none.add')}</Button>
      {adding && <HouseDialog onClose={() => setAdding(false)} />}
    </div>
  );
}

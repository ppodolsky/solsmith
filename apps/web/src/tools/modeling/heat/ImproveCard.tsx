import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Bundle, EnergyReport, Goal, HeatReport, Improvement } from '@buildkit/framing';
import { Fold } from '@/components/fold';
import { NativeSelect } from '@/components/native-select';
import { Button } from '@/components/ui/button';
import { years } from '@/lib/format';
import { useMoney } from '../design/said';
import { Section } from '../ui';
import { useBundle, useChangeName, useImprove, useImprovements } from './energy';
import { useHeatUnits } from './report';

/** So many are shown at once, and only those that pay for themselves before they wear out. */
const FEW = 3;
const LASTS = 50; // years
const GOALS = [10, 20, 30] as const;

/** What to make better first: every way tried on this house, the soonest paid back on top, and the best of them together. */
export function ImproveCard({ r, energy }: { r: HeatReport; energy: EnergyReport }) {
  const { t } = useTranslation('heat');
  const all = useImprovements(r.house);
  const { isBusy, improve } = useImprove();
  const row = (i: Improvement) => <Row key={i.key} r={r} i={i} isBusy={isBusy} onDo={() => improve(i.commands)} />;
  if (!all) return <Section title={t('better.title')}>{<p className="text-sm text-muted-foreground">{t('better.working')}</p>}</Section>;
  // without prices nothing is known about when it pays
  const good = all.filter((i) => i.payback === null || i.payback <= LASTS);
  const first = good.slice(0, FEW);
  const rest = all.filter((i) => !first.includes(i));
  return (
    <Section title={t('better.title')}>
      {first.length ? <ul className="divide-y">{first.map(row)}</ul> : <p className="text-sm">{t('better.none')}</p>}
      {rest.length > 0 && (
        <Fold title={t('better.more')} note={String(rest.length)}>
          <ul className="divide-y">{rest.map(row)}</ul>
        </Fold>
      )}
      <Together r={r} energy={energy} isBusy={isBusy} onDo={(b) => improve(b.commands)} />
      <Fold title={t('better.how')}>
        <p className="text-muted-foreground">{t('better.about')}</p>
      </Fold>
    </Section>
  );
}

/** "saves about 60 € a year, costs about 710 €". */
function useGain(r: HeatReport): (i: Pick<Improvement, 'kWh' | 'saves' | 'cost' | 'isGuess'>) => string {
  const { t } = useTranslation('heat');
  const money = useMoney();
  const units = useHeatUnits(r.code);
  const about = (total: number) => money({ total, isAbout: true });
  return ({ kWh, saves, cost, isGuess }) => {
    const saved = t('better.saves', { value: saves === null ? units.energy(kWh) : about(saves) });
    if (cost === null) return saved;
    const costs = cost <= 0 ? t('better.free') : t('better.costs', { value: about(cost) });
    return `${saved}, ${costs}${isGuess ? ` (${t('better.guess')})` : ''}`;
  };
}

function Row({ r, i, isBusy, onDo }: { r: HeatReport; i: Improvement; isBusy: boolean; onDo: () => void }) {
  const { t } = useTranslation('heat');
  const name = useChangeName()(i.change);
  const gain = useGain(r);
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 py-2 text-sm">
      <div className="min-w-0">
        <p className="font-medium">{name}</p>
        <p className="text-muted-foreground">{gain(i)}</p>
        {i.payback !== null && <p>{pays(t, i.payback)}</p>}
      </div>
      <Button size="sm" variant="outline" disabled={isBusy} onClick={onDo} aria-label={`${t('better.do')}: ${name}`}>
        {t('better.do')}
      </Button>
    </li>
  );
}
const pays = (t: ReturnType<typeof useTranslation<'heat'>>['t'], payback: number): string =>
  payback < 0.5 ? t('better.atOnce') : t('better.pays', { years: years(Math.max(1, Math.round(payback))) });

function Together({ r, energy, isBusy, onDo }: { r: HeatReport; energy: EnergyReport; isBusy: boolean; onDo: (b: Bundle) => void }) {
  const { t } = useTranslation('heat');
  const nameOf = useChangeName();
  const gain = useGain(r);
  const next = energy.rating?.kind === 'class' ? energy.rating.next : null;
  const [chosen, setChosen] = useState<Goal | null>(null);
  const goal: Goal = chosen === 'class' && !next ? { years: 20 } : (chosen ?? (next ? 'class' : { years: 20 }));
  const best = useBundle(r.house, goal);
  // steps of the same thing are told of as one
  const names = best ? [...new Map(best.ways.map((w) => [w.key, sumOf(best, w.key)])).values()].map(nameOf) : [];
  return (
    <div className="space-y-2 rounded-lg bg-muted/60 p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor="w-goal" className="font-medium">
          {t('better.together')}
        </label>
        <NativeSelect
          id="w-goal"
          className="[&>select]:font-sans"
          value={goal === 'class' ? goal : String(goal.years)}
          onChange={(e) => setChosen(e.target.value === 'class' ? 'class' : { years: Number(e.target.value) })}
        >
          {next && <option value="class">{t('better.toClass', { letter: next.letter })}</option>}
          {GOALS.map((n) => (
            <option key={n} value={n}>
              {t('better.within', { years: years(n) })}
            </option>
          ))}
        </NativeSelect>
      </div>
      {best === undefined ? (
        <p className="text-muted-foreground">{t('better.working')}</p>
      ) : !best?.reached ? (
        <p>{t(goal === 'class' ? 'better.notReached' : 'better.noneInTime')}</p>
      ) : (
        <>
          <ul className="list-disc pl-4">
            {names.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
          <p className="text-muted-foreground first-letter:uppercase">
            {gain(best)}
            {best.payback !== null && `, ${pays(t, best.payback)}`}.
          </p>
          <Button size="sm" disabled={isBusy} onClick={() => onDo(best)}>
            {isBusy ? t('better.working') : t('better.doAll')}
          </Button>
        </>
      )}
    </div>
  );
}

/** All steps of one thing as one change. */
function sumOf(b: Bundle, key: string) {
  const steps = b.ways.filter((w) => w.key === key).map((w) => w.change);
  const last = steps.at(-1)!;
  if (!('more' in last)) return last;
  return { ...last, more: steps.reduce((s, c) => s + ('more' in c ? c.more : 0), 0) };
}

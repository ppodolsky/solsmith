import { useTranslation } from 'react-i18next';
import { DOCS } from '@buildkit/norms';
import type { EnergyReport, HeatReport } from '@buildkit/framing';
import { fmt } from '@/lib/format';
import { useMoney } from '../design/said';
import { useLoadUnits } from '../loads/site';
import { Figure } from './Figure';
import { useHeatUnits } from './report';

/** How good the house is: its class, or where there is none, what it takes beside others. */
export function Rated({ r, energy: { rating, perMetre } }: { r: HeatReport; energy: EnergyReport }) {
  const { t } = useTranslation('heat');
  const units = useHeatUnits(r.code);
  const year = t('running.year', { value: units.energyPerArea(perMetre) });
  if (rating?.kind === 'class') return <Figure name={t('running.class')} value={rating.letter.replace('-', '−')} more={year} />;
  if (!rating) return <Figure name={t('answer.energy')} value={units.energyPerArea(perMetre)} />;
  return (
    <Figure
      name={t('running.heat')}
      value={units.energyPerArea(rating.value)}
      more={t('running.usual', { value: units.energyPerArea(rating.usual) })}
    />
  );
}

/** What the energy goes for, and by what the house is judged. */
export function Running({ r, energy }: { r: HeatReport; energy: EnergyReport }) {
  const { t } = useTranslation('heat');
  const units = useHeatUnits(r.code);
  const money = useMoney();
  const { clause } = useLoadUnits();
  const { rating, bills } = energy;
  const priceOf = (what: 'rooms' | 'water' | 'air') =>
    bills.find((b) => (what === 'air' ? b.fuel === 'electricity' : b === bills[0]))?.price;
  const less = rating && Math.round(Math.abs(rating.value));
  return (
    <>
      <dl className="grid grid-cols-[minmax(0,1fr)_auto_auto] gap-x-4 gap-y-1">
        {(['rooms', 'water', 'air'] as const).map((what) => {
          const price = priceOf(what);
          return (
            <div key={what} className="col-span-3 grid grid-cols-subgrid">
              <dt>{t(`running.${what}`)}</dt>
              <dd className="text-right font-mono">{units.energy(energy[what])}</dd>
              <dd className="text-right font-mono">{price ? money({ total: energy[what] * price.value, isAbout: true }) : ''}</dd>
            </div>
          );
        })}
      </dl>
      <p className="text-muted-foreground">
        {energy.warmer === 'air' && `${t('ground.factor', { value: fmt(energy.factor, 1) })}. `}
        {t('running.carbon', { value: fmt(energy.carbon / 1000, 1) })}
      </p>
      {rating && (
        <p className="text-muted-foreground">
          {rating.kind === 'compared'
            ? t('running.noClass')
            : rating.by === 'de'
              ? t('running.german', { value: units.energyPerArea(rating.value) })
              : t(rating.value > 0 ? 'running.over' : 'running.under', { value: String(less) })}{' '}
          {rating.refs.map((x) => `${DOCS[x.doc].number}, ${clause(x.clause)}`).join('; ')}.
        </p>
      )}
    </>
  );
}

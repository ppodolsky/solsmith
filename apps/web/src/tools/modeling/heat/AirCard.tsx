import { useTranslation } from 'react-i18next';
import type { HeatReport } from '@buildkit/framing';
import { airHeat } from '@buildkit/physics';
import { Fold } from '@/components/fold';
import { fmt } from '@/lib/format';
import { useUnits } from '../model/derived';
import { Section } from '../ui';
import { Figure } from './AnswerCard';
import { Asked } from './LossesCard';
import { useHeatUnits } from './report';

const DAYS = [31, 28.25, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const HOURS = 8766; // in a year

/** Fresh air: how much, what the recuperator gives back, and the ducts for it. */
export function AirCard({ r }: { r: HeatReport }) {
  const { t } = useTranslation('heat');
  const u = useUnits();
  const units = useHeatUnits(r.code);
  const { air } = r;
  // what would have to be heated again without it, in the months there is heating
  const saved = r.weather.monthly.reduce(
    (s, out, m) => s + (r.months[m]!.heating > 1 ? (airHeat(air.always) - airHeat(air.always, air.back)) * (r.inside - out) * DAYS[m]! * 0.024 : 0), // prettier-ignore
    0,
  );
  const { recovery, stack } = air;
  return (
    <Section title={t('air.title')}>
      <dl className="grid gap-3 sm:grid-cols-3">
        <Figure name={t('air.always')} value={units.flow(air.always)} />
        <Figure name={t('air.boost')} value={units.flow(air.boost)} />
        {air.back > 0 && (
          <Figure
            name={t('air.back')}
            value={units.energy(saved)}
            {...(air.supply !== null && { more: t('air.supply', { value: units.temp(air.supply) }) })}
          />
        )}
      </dl>
      {recovery && !recovery.ok && (
        <p className="text-sm font-medium text-err">
          {t(air.back ? 'air.weak' : 'air.due', { value: fmt(recovery.least * 100, 0) })}{' '}
          <span className="font-normal text-muted-foreground">
            <Asked by={recovery.ref} />
          </span>
        </p>
      )}
      {stack && (
        <p className="text-sm">
          {t('air.stack', {
            n: String(stack.count),
            duct: `Ø${u.len(stack.duct)}`,
            height: u.long(Math.round(stack.height * 10) * 100),
            cool: units.flow(stack.cool),
            mild: units.flow(stack.mild),
          })}
        </p>
      )}
      <Fold title={t('air.ducts')} note={`Ø${u.len(air.trunk)}`}>
        <ul className="divide-y">
          {air.outlets.map((o) => (
            <li key={`${o.room} ${o.way}`} className="grid grid-cols-[minmax(0,1fr)_5rem_5.5rem_4.5rem] items-baseline gap-2 py-1.5">
              <span>
                {t(`air.room.${o.room}`)}
                {o.count > 1 && ` × ${o.count}`}
              </span>
              <span className="text-muted-foreground">{t(`air.way.${o.way}`)}</span>
              <span className="text-right font-mono text-xs">{units.flow(o.flow)}</span>
              <span className="text-right font-mono text-xs">{stack ? '' : `Ø${u.len(o.duct)}`}</span>
            </li>
          ))}
          {!stack && (
            <li className="flex justify-between gap-2 py-1.5 font-medium">
              <span>{t('air.trunk')}</span>
              <span className="font-mono text-xs">Ø{u.len(air.trunk)}</span>
            </li>
          )}
        </ul>
        {air.ice !== null && air.preheat > 0 && <p>{t('air.preheat', { at: units.temp(air.ice), power: units.power(air.preheat) })}</p>}
        {air.fans > 0 && <p>{t('air.fans', { power: units.power(air.fans), year: units.energy((air.fans * HOURS) / 1000) })}</p>}
        <p>{t('air.carbon', { value: fmt(Math.round(air.carbon / 10) * 10, 0) })}</p>
        <p className="text-xs text-muted-foreground">
          <Asked by={air.want.refs[0]!} />
        </p>
      </Fold>
    </Section>
  );
}

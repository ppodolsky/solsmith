import { useTranslation } from 'react-i18next';
import type { HeatReport } from '@buildkit/framing';
import { Fold } from '@/components/fold';
import { fmt } from '@/lib/format';
import { useUnits } from '../model/derived';
import { Section } from '../ui';
import { Figure } from './AnswerCard';
import { Asked } from './LossesCard';
import { NumberTable } from './NumberTable';
import { useHeatUnits } from './report';

/** Fresh air: how much, what the recuperator gives back, and the ducts for it. */
export function AirCard({ r }: { r: HeatReport }) {
  const { t } = useTranslation('heat');
  const u = useUnits();
  const units = useHeatUnits(r.code);
  const { air } = r;
  const { recovery, stack, winter } = air;
  const share = (v: number) => `${fmt(v * 100, 0)} %`;
  return (
    <Section title={t('air.title')}>
      <dl className="grid gap-3 sm:grid-cols-3">
        <Figure name={t('air.always')} value={units.flow(air.always)} />
        <Figure name={t('air.boost')} value={units.flow(air.boost)} />
        {winter && <Figure name={t('air.net')} value={share(winter.net)} more={t('air.netMore', { value: units.energy(winter.gives) })} />}
      </dl>
      {winter && (
        <p className="text-sm">
          {t('air.factor', { value: fmt(winter.factor, 1) })}
          {air.supply !== null && ` ${t('air.supply', { value: units.temp(air.supply) })}`}
        </p>
      )}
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
            height: u.level(stack.height),
            cool: units.flow(stack.cool),
            mild: units.flow(stack.mild),
            coolAt: u.temp(5),
            mildAt: u.temp(15),
          })}
        </p>
      )}
      {winter && (
        <Fold title={t('air.compare')} note={t(`air.kinds.${winter.kind}`)}>
          <NumberTable
            head={[t('air.col.kind'), t('air.col.back'), t('air.col.net'), t('air.col.power'), t('air.col.damp')]}
            rows={air.kinds.map((k) => ({
              name: t(`air.kinds.${k.kind}`),
              cells: [share(k.back), share(k.net), fmt(k.fans + k.heater, 0), share(k.humidity)],
              isMine: k === winter,
            }))}
          />
          <p className="text-xs text-muted-foreground">{t('air.compareHint')}</p>
        </Fold>
      )}
      <Fold title={t('air.ducts')} note={`Ø${u.len(air.trunk)}`}>
        <ul className="divide-y">
          {air.outlets.map((o) => (
            <li key={`${o.room} ${o.way}`} className="grid grid-cols-[minmax(0,1fr)_4rem_5.5rem_3.25rem] items-baseline gap-2 py-1.5">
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
        {air.ice !== null && air.preheat > 0 && <p>{t('air.preheat', { at: units.temp(air.ice), power: units.electric(air.preheat) })}</p>}
        {air.fans > 0 && <p>{t('air.fans', { power: units.electric(air.fans), year: units.energy(r.electricity.air) })}</p>}
        <p>{t('air.damp', { value: share(air.humidity) })}</p>
        <p>{t('air.carbon', { value: fmt(Math.round(air.carbon / 10) * 10, 0) })}</p>
        <p className="text-xs text-muted-foreground">
          <Asked by={air.want.refs[0]!} />
        </p>
      </Fold>
    </Section>
  );
}

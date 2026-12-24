import { useTranslation } from 'react-i18next';
import type { HeatReport } from '@buildkit/framing';
import { Fold, FoldCard } from '@/components/fold';
import { fmt } from '@/lib/format';
import { Figure } from '../heat/AnswerCard';
import { Asked } from '../heat/LossesCard';
import { NumberTable } from '../heat/NumberTable';
import { useHeatUnits } from '../heat/report';

/** What a recuperator gives back over the winter, its ice and its fans, and how damp the rooms are. */
export function BackCard({ r }: { r: HeatReport }) {
  const { t } = useTranslation('air');
  const units = useHeatUnits(r.code);
  const { air } = r;
  const { winter } = air;
  const share = (v: number) => `${fmt(v * 100, 0)} %`;
  return (
    <FoldCard title={t(winter ? 'back.title' : 'back.damp')} note={winter ? share(winter.net) : share(air.humidity)}>
      {winter && (
        <>
          <dl>
            <Figure name={t('back.net')} value={share(winter.net)} more={t('back.netMore', { value: units.energy(winter.gives) })} />
          </dl>
          <p>
            {t('back.factor', { value: fmt(winter.factor, 1) })}
            {air.supply !== null && ` ${t('back.supply', { value: units.temp(air.supply) })}`}
          </p>
        </>
      )}
      {air.ice !== null && air.preheat > 0 && <p>{t('back.preheat', { at: units.temp(air.ice), power: units.electric(air.preheat) })}</p>}
      {air.fans > 0 && <p>{t('back.fans', { power: units.electric(air.fans), year: units.energy(r.electricity.air) })}</p>}
      <p>{t('back.humid', { value: share(air.humidity) })}</p>
      <p>{t('back.carbon', { value: fmt(Math.round(air.carbon / 10) * 10, 0) })}</p>
      {winter && (
        <Fold title={t('back.compare')} note={t(`back.kinds.${winter.kind}`)}>
          <NumberTable
            head={[t('back.col.kind'), t('back.col.back'), t('back.col.net'), t('back.col.power'), t('back.col.damp')]}
            rows={air.kinds.map((k) => ({
              name: t(`back.kinds.${k.kind}`),
              cells: [share(k.back), share(k.net), fmt(k.fans + k.heater, 0), share(k.humidity)],
              isMine: k === winter,
            }))}
          />
          <p className="text-xs text-muted-foreground">{t('back.compareHint')}</p>
        </Fold>
      )}
      <p className="text-xs text-muted-foreground">
        <Asked by={air.want.refs[0]!} />
      </p>
    </FoldCard>
  );
}

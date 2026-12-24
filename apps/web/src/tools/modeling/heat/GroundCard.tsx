import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { act, loopOf, type GroundHeat, type HeatReport, type LoopKind } from '@buildkit/framing';
import { FoldCard } from '@/components/fold';
import { Button } from '@/components/ui/button';
import { fmt } from '@/lib/format';
import { useProject } from '@/project/store';
import { MadeDialog } from '../design/MadeDialog';
import { Section } from '../ui';
import { Figure } from './Figure';
import { MonthLines } from './charts';
import { loopCommand, useFits, useLoopSize, useRefit } from './loop';
import { useHeatUnits } from './report';

/** A heat pump on pipes in the ground: what it could be, or how the one that is there does over the years. */
export function GroundCard({ r }: { r: HeatReport }) {
  return r.ground ? <Pump r={r} g={r.ground} /> : <Offers r={r} />;
}

function Offers({ r }: { r: HeatReport }) {
  const { t } = useTranslation('heat');
  const units = useHeatUnits(r.code);
  const size = useLoopSize();
  const fits = useFits(r);
  // pipes are put in to warm the house with them, whatever warmed it before
  const isOther = !!useProject((s) => s.model.energy?.source);
  const add = (kind: LoopKind) =>
    useProject.getState().do([loopCommand(kind, t('ground.title')), ...(isOther ? [act('energy', { source: null })] : [])]);
  return (
    <FoldCard title={t('ground.title')}>
      <p className="text-muted-foreground">{t('ground.offer', { years: String(fits[0]?.years ?? 25) })}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {fits.map((g) => (
          <Button
            key={g.kind}
            variant="outline"
            className="h-auto min-w-0 flex-col items-start gap-1 px-4 py-3 text-left whitespace-normal"
            onClick={() => add(g.kind)}
          >
            <span className="font-semibold">{t(`ground.kind.${g.kind}`)}</span>
            {g.ok ? (
              <>
                <span className="font-mono text-xs">{size(g)}</span>
                <span className="text-xs font-normal text-muted-foreground">
                  {t('ground.electricity')}: {units.energy(sum(g.last.electricity))}
                </span>
              </>
            ) : (
              <span className="text-xs font-normal text-muted-foreground">{t('ground.tooSmall')}</span>
            )}
          </Button>
        ))}
      </div>
    </FoldCard>
  );
}

function Pump({ r, g }: { r: HeatReport; g: GroundHeat }) {
  const { t } = useTranslation('heat');
  const units = useHeatUnits(r.code);
  const size = useLoopSize();
  const model = useProject((s) => s.model);
  const [changing, setChanging] = useState(false);
  const loop = loopOf(model);
  const refit = useRefit();
  return (
    <Section
      title={
        <>
          {t('ground.title')} <span className="font-normal text-muted-foreground">{`${t(`ground.kind.${g.loop.kind}`)}, ${size(g)}`}</span>
        </>
      }
      action={
        <Button variant="outline" size="sm" onClick={() => setChanging(true)}>
          {t('ground.change')}
        </Button>
      }
    >
      <p className="text-sm">{t('ground.factor', { value: fmt(g.last.whole, 1) })}.</p>
      <dl className="grid gap-3 sm:grid-cols-3">
        <Figure
          name={t('ground.electricity')}
          value={units.energy(sum(g.last.electricity))}
          more={t('ground.first', { value: units.energy(sum(g.first.electricity)) })}
        />
        <Figure name={t('ground.power')} value={units.power(g.power)} more={t('ground.powerMore')} />
        <Figure name={t('ground.coldest')} value={units.temp(g.coldest)} more={t('ground.limit', { value: units.temp(g.least) })} />
      </dl>
      {!g.ok && (
        <Button size="sm" onClick={() => refit(g)}>
          {t('ground.resize')}
        </Button>
      )}
      <h3 className="pt-1 text-sm font-medium">{t('ground.liquid')}</h3>
      <MonthLines
        label={t('ground.liquid')}
        series={[
          { name: t('ground.line.first'), color: 'var(--chart-warm)', values: g.first.liquid },
          { name: t('ground.line.last', { years: String(g.years) }), color: 'var(--chart-cold)', values: g.last.liquid },
        ]}
        limit={{ value: g.least, name: t('ground.limitLine', { value: units.temp(g.least) }) }}
        show={units.temp}
      />
      <p className="text-xs text-muted-foreground">{t('ground.survey')}</p>
      {changing && loop && <MadeDialog id={loop.id} onClose={() => setChanging(false)} />}
    </Section>
  );
}

const sum = (all: readonly number[]) => all.reduce((s, v) => s + v, 0);

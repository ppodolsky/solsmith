import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { HeatReport } from '@buildkit/framing';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { doing } from '@/project/store';
import { MadeDialog } from '../design/MadeDialog';
import { VERDICT_LOOK } from '../loads/VerdictBlock';
import { Section } from '../ui';
import { useRefit } from './loop';
import { partsOf, useHeatUnits, usePartName } from './report';

export const LOOK = { ok: VERDICT_LOOK.go, bad: VERDICT_LOOK.no, open: VERDICT_LOOK.unclear } as const;

/** Warm and dry or not, what is wrong, and the three numbers everybody asks for. */
export function AnswerCard({ r }: { r: HeatReport }) {
  const { t } = useTranslation('heat');
  const units = useHeatUnits(r.code);
  const [choosing, setChoosing] = useState(false);
  const { Icon, text, box } = LOOK[r.verdict];
  const wrong = useProblems(r);
  const [thin, open] = [r.faces.some((f) => !f.holds) || r.units.some((x) => !x.holds), r.verdict === 'open'];
  const { ground } = r;
  const refit = useRefit();
  // when it is the pipes alone, the layers have nothing to do with it
  const onlyPipes = ground && !ground.ok && wrong.length === 1;
  return (
    <Section title={`${r.name}, ${r.weather.place}`}>
      <div role="status" className={cn('flex gap-3 rounded-lg border px-4 py-3', box)}>
        <Icon className={cn('mt-0.5 size-6 shrink-0', text)} />
        <div className="space-y-1">
          <p className="text-base font-semibold">{t(`answer.${r.verdict}`)}</p>
          {r.verdict === 'ok' ? (
            <p className="text-sm">{t('answer.okHint')}</p>
          ) : (
            <ul className={cn('space-y-1 text-sm', wrong.length > 1 && 'list-disc pl-4')}>
              {wrong.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          )}
        </div>
      </div>
      {onlyPipes ? (
        <Button onClick={() => refit(ground)}>{t('ground.resize')}</Button>
      ) : (
        (open || r.verdict === 'bad') && (
          <div className="flex flex-wrap items-center gap-2">
            {open ? (
              <Button onClick={() => doing.now('remake', r.house, { warm: true })}>{t('answer.warm')}</Button>
            ) : (
              thin && <Button onClick={() => doing.now('remake', r.house, { fit: true })}>{t('answer.fit')}</Button>
            )}
            <Button variant="outline" onClick={() => setChoosing(true)}>
              {t('answer.layers')}
            </Button>
            <span className="text-xs text-muted-foreground">{t('answer.lost')}</span>
          </div>
        )
      )}
      <dl className="grid gap-3 sm:grid-cols-3">
        <Figure name={t('answer.peak', { value: units.temp(r.weather.design) })} value={units.power(r.peak)} />
        <Figure name={t('answer.year')} value={units.energy(r.year)} more={units.energyPerArea(r.perMetre)} />
        {ground ? (
          <Figure
            name={t('answer.power')}
            value={units.energy(r.electricity.air + (r.electricity.pump ?? 0))}
            more={t('answer.powerMore')}
          />
        ) : (
          <Figure name={t('answer.air')} value={units.flow(r.air.always)} more={t('answer.airMore', { value: units.flow(r.air.boost) })} />
        )}
      </dl>
      {choosing && <MadeDialog id={r.house} onClose={() => setChoosing(false)} />}
    </Section>
  );
}

/** What is wrong or missing, a sentence for each. */
function useProblems(r: HeatReport): string[] {
  const { t } = useTranslation('heat');
  const units = useHeatUnits(r.code);
  const nameOf = usePartName();
  const parts = partsOf(r.faces);
  const tooCold = units.isR ? 'answer.cold' : 'answer.coldU';
  const out: string[] = r.envelope.missing.map((m) => t(`answer.missing.${m}`));
  if (out.length) return out;
  for (const p of parts) {
    const name = nameOf(p, parts);
    const { worst: f } = p;
    if (f.want && !f.holds) out.push(t(tooCold, { name, is: units.holds(f.r), want: units.holds(f.want.r) }));
    if (p.faces.some((x) => x.damp?.state === 'wet')) out.push(t('answer.wet', { name }));
    if (p.faces.some((x) => (x.skin?.spare ?? 0) < 0)) out.push(t('answer.skin', { name }));
    if (p.faces.some((x) => x.wrongFilm)) out.push(t('answer.film', { name }));
  }
  for (const kind of ['window', 'door'] as const) {
    const bad = r.units.filter((x) => x.unit.kind === kind && !x.holds).sort((a, b) => b.unit.material.u - a.unit.material.u)[0];
    if (bad?.want)
      out.push(
        t('answer.coldU', { name: t(`part.${kind}`), is: units.conductance(bad.unit.material.u), want: units.conductance(1 / bad.want.r) }),
      );
  }
  const g = r.ground;
  if (g && !g.ok) out.push(t('answer.loop', { years: String(g.years), is: units.temp(g.coldest), least: units.temp(g.least) }));
  return out;
}

export function Figure({ name, value, more }: { name: string; value: string; more?: string }) {
  return (
    <div className="rounded-lg bg-muted/60 px-3 py-2">
      <dt className="text-xs text-muted-foreground">{name}</dt>
      <dd className="font-mono text-lg font-semibold">{value}</dd>
      {more && <dd className="text-xs text-muted-foreground">{more}</dd>}
    </div>
  );
}

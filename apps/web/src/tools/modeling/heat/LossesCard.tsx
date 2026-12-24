import { ChevronDown, Check, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { HeatReport, WarmUnit } from '@buildkit/framing';
import { DOCS, type HeatWant, type Ref } from '@buildkit/norms';
import { cn } from '@/lib/utils';
import { useLoadUnits } from '../loads/site';
import { useUnits } from '../model/derived';
import { Section } from '../ui';
import { PiePicture } from './PiePicture';
import { partsOf, useHeatUnits, useHolds, usePartName, type Part } from './report';

const GRAMS = 1000;

/** Every way the heat goes out, with what holds it there; a tap opens the layers. */
export function LossesCard({ r }: { r: HeatReport }) {
  const { t } = useTranslation('heat');
  const u = useUnits();
  const units = useHeatUnits(r.code);
  const holds = useHolds(units);
  const nameOf = usePartName();
  const parts = partsOf(r.faces);
  const openings = (['window', 'door'] as const).flatMap((kind) => {
    const all = r.units.filter((x) => x.unit.kind === kind);
    return all.length ? [{ kind, all, loss: all.reduce((s, x) => s + x.loss, 0) }] : [];
  });
  const most = Math.max(...parts.map((p) => p.loss), ...openings.map((o) => o.loss), r.air.peak);
  return (
    <Section title={t('losses.title')} action={<span className="text-xs text-muted-foreground">{t('losses.hint')}</span>}>
      <ul className="divide-y">
        {parts.map((p) => {
          const fine = p.faces.every((f) => f.holds && f.damp?.state !== 'wet' && (f.skin?.spare ?? 0) >= 0 && !f.wrongFilm);
          const name = nameOf(p, parts);
          return (
            <Row
              key={p.key}
              name={name}
              size={u.area(p.area)}
              held={holds(p.worst.r, p.worst.want)}
              fine={fine}
              watts={units.power(p.loss)}
              share={p.loss / most}
            >
              <PiePicture part={p} name={name} units={units} />
              <About p={p} />
            </Row>
          );
        })}
        {openings.map(({ kind, all, loss }) => {
          const worst = all.reduce((a, b) => (b.unit.material.u > a.unit.material.u ? b : a));
          const is = units.conductance(worst.unit.material.u);
          return (
            <Row
              key={kind}
              name={t(`part.${kind}`)}
              size={u.area(all.reduce((s, x) => s + x.unit.area, 0))}
              held={worst.want ? t('losses.most', { is, want: units.conductance(1 / worst.want.r).replace(/^U[ -]/, '') }) : is}
              fine={all.every((x) => x.holds)}
              watts={units.power(loss)}
              share={loss / most}
            >
              <Openings all={all} />
            </Row>
          );
        })}
        <Row name={t('part.air')} size={units.flow(r.air.always)} held="" fine watts={units.power(r.air.peak)} share={r.air.peak / most}>
          <p className="text-muted-foreground">{t('losses.leaks', { leaks: units.flow(r.air.leaks) })}</p>
        </Row>
      </ul>
    </Section>
  );
}

function Row(p: { name: string; size: string; held: string; fine: boolean; watts: string; share: number; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const Icon = p.fine ? Check : X;
  return (
    <li>
      <details className="group" onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary className="grid cursor-pointer list-none grid-cols-[minmax(0,1fr)_auto_1rem] items-center gap-x-3 gap-y-1 py-2.5 text-sm sm:grid-cols-[13rem_minmax(0,1fr)_6rem_1rem] [&::-webkit-details-marker]:hidden">
          <span className="min-w-0">
            <span className="font-medium">{p.name}</span> <span className="text-xs text-muted-foreground">{p.size}</span>
            {p.held && (
              <span className="flex items-center gap-1 font-mono text-xs">
                <Icon className={cn('size-3.5 shrink-0', p.fine ? 'text-ok' : 'text-err')} /> {p.held}
              </span>
            )}
          </span>
          <span className="h-3 max-sm:order-last max-sm:col-span-3">
            <span
              className="block h-full min-w-0.5 rounded-r-[4px] bg-[var(--chart-warm)]"
              style={{ width: `${Math.max(0, p.share) * 100}%` }}
            />
          </span>
          <span className="text-right font-mono font-medium">{p.watts}</span>
          <ChevronDown className="size-4 text-muted-foreground transition-transform group-open:rotate-180" />
        </summary>
        <div className="space-y-3 pb-4 text-sm">{open && p.children}</div>
      </details>
    </li>
  );
}

function About({ p }: { p: Part }) {
  const { t } = useTranslation('heat');
  const u = useUnits();
  const { damp, want } = p.worst;
  // of faces built alike the wettest one speaks
  const wettest = p.faces.reduce((a, f) => ((f.damp?.most?.most ?? 0) > (a.damp?.most?.most ?? 0) ? f : a), p.worst);
  const state = wettest.damp?.state;
  return (
    <>
      {damp && state && (
        <p className={cn(state === 'wet' && 'font-medium text-err')}>
          {t(`losses.damp.${state}`, { value: u.damp((wettest.damp?.most?.most ?? 0) * GRAMS) })}
        </p>
      )}
      <Source want={want} />
    </>
  );
}

function Source({ want }: { want: HeatWant | null }) {
  const { t } = useTranslation('heat');
  if (!want) return <p className="text-xs text-muted-foreground">{t('losses.free')}</p>;
  return (
    <p className="text-xs text-muted-foreground">
      <Asked by={want.ref} />
      {want.borrowed && ` ${t('losses.borrowed')}`}
    </p>
  );
}

export function Asked({ by }: { by: Ref }) {
  const { t } = useTranslation('heat');
  const { clause } = useLoadUnits();
  return <>{t('losses.source', { doc: `${DOCS[by.doc].number}, ${clause(by.clause)}` })}.</>;
}

/** Of several windows together: the small ones let more through than the large. */
const sumOf = (all: readonly WarmUnit[]) => all.reduce((s, x) => s + x.u * x.unit.area, 0) / all.reduce((s, x) => s + x.unit.area, 0);

function Openings({ all }: { all: readonly WarmUnit[] }) {
  const { t } = useTranslation('heat');
  const u = useUnits();
  const units = useHeatUnits(null);
  const kinds = new Map<string, WarmUnit[]>();
  for (const x of all) kinds.set(x.unit.material.id, [...(kinds.get(x.unit.material.id) ?? []), x]);
  const sum = (of: (x: WarmUnit) => number) => all.reduce((s, x) => s + of(x), 0);
  const panes = all.flatMap((x) => x.glass ?? []);
  const coldest = panes.length ? panes.reduce((a, b) => (b.inside < a.inside ? b : a)) : null;
  return (
    <>
      <ul className="space-y-1">
        {[...kinds.values()].map((k) => (
          <li key={k[0]!.unit.material.id} className="flex justify-between gap-3">
            <span>{t('losses.count', { n: String(k.length), name: u.name(k[0]!.unit.material) })}</span>
            <span className="shrink-0 font-mono text-xs">
              {k[0]!.glass
                ? t('losses.glass', { all: units.conductance(sumOf(k)), glass: units.conductance(k[0]!.glass.u).replace(/^U[ -]/, '') })
                : units.conductance(sumOf(k))}
            </span>
          </li>
        ))}
      </ul>
      {coldest && (
        <p className={cn(coldest.mists && 'font-medium text-err')}>
          {t(coldest.mists ? 'losses.mists' : 'losses.clear', { value: units.temp(coldest.inside) })}
        </p>
      )}
      {coldest && (
        <p>{t('losses.winter', { sun: units.energy(sum((x) => x.winter.sun)), lost: units.energy(sum((x) => x.winter.lost)) })}</p>
      )}
      <Source want={all[0]!.want} />
    </>
  );
}

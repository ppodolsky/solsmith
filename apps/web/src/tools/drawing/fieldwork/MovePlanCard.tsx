import { ArrowRight, ChevronDown } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { needsMove, type Correction, type Pile, type Plan, type SetoutStep } from '@buildkit/pile-field';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { fmt, sfmt } from '@/lib/format';
import { cn } from '@/lib/utils';
import { pileLabel, useFieldwork } from '../model/derived';
import { useCadEditor } from '@/cad';
import { useProject } from '../model/store';
import { focusReading } from './helpers';
import { MoveCard } from './MoveCard';
import { Note } from './Note';
import { SetoutCard } from './SetoutCard';

const bold = { b: <b /> };

function Summary({ plan, piles }: { plan: Plan; piles: readonly Pile[] }) {
  const { t } = useTranslation('fieldwork');
  const L = (id: string) => pileLabel(piles, id);
  switch (plan.status) {
    case 'empty':
      return <Note>{t('movePlan.summary.empty')}</Note>;
    case 'under':
      return (
        <Note tone="warn">
          <Trans t={t} i18nKey="movePlan.summary.under" values={{ rank: plan.rank, need: plan.need }} components={bold} />
        </Note>
      );
    case 'contradictory':
      return (
        <Note tone="err">
          <Trans
            t={t}
            i18nKey="movePlan.summary.contradictory"
            values={{
              a: L(plan.worst.a),
              b: L(plan.worst.b),
              error: sfmt(plan.worst.blunder),
              alike: plan.alike.length > 1 ? t('movePlan.summary.alike', { count: plan.alike.length }) : '',
            }}
            components={bold}
          />
        </Note>
      );
    case 'pinconflict':
      return (
        <Note tone="warn">
          <Trans t={t} i18nKey="movePlan.summary.pinConflict" components={bold} />
        </Note>
      );
    case 'ok': {
      const n = plan.moves.length;
      if (!n)
        return (
          <Note tone="ok">
            <b>{t('movePlan.summary.allWithin')}</b>
            {plan.derived.length ? t('movePlan.summary.thenOthers') : t('movePlan.summary.noMoves')}
          </Note>
        );
      return (
        <Note>
          <Trans t={t} i18nKey="movePlan.summary.moves" count={n} values={{ measured: plan.measured.length }} components={bold} />
          {plan.derived.length ? t('movePlan.summary.thenDerived', { count: plan.derived.length }) : ''}
        </Note>
      );
    }
  }
}

/** Some piles are ticked as moved: when all are, one button turns their old readings into the next ones to take. */
function AfterMoving() {
  const { t } = useTranslation('fieldwork');
  const { moved = [], measurements } = useProject((s) => s.fieldwork);
  const stale = measurements.filter((m) => m.reading != null && (moved.includes(m.a) || moved.includes(m.b)));
  if (!stale.length) return null;
  return (
    <div className="sticky bottom-3 z-10 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-warn/50 bg-card p-3 text-sm shadow-md">
      <span className="min-w-40 flex-1">
        <b>{t('movePlan.moved.count', { count: moved.length })}</b> {t('movePlan.moved.hint')}
      </span>
      <Button
        className="max-sm:w-full"
        onClick={() => {
          useProject.getState().startRemeasuring();
          focusReading(stale[0]!.id);
        }}
      >
        {t('movePlan.moved.remeasure', { count: stale.length })} <ArrowRight />
      </Button>
    </div>
  );
}

/** Cards in the field's own arrangement (rows × columns) when it fits, otherwise in move order. */
function CardsGrid({ plan, piles, setout }: { plan: Plan; piles: readonly Pile[]; setout: readonly SetoutStep[] }) {
  const tol = useProject((s) => s.fieldwork.tolerance);
  const hover = useCadEditor((s) => s.hover);
  const host = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = host.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(e!.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const xs = [...new Set(piles.map((p) => Math.round(p.x)))].sort((a, b) => a - b);
  const ys = [...new Set(piles.map((p) => Math.round(p.y)))].sort((a, b) => b - a); // top row first (Y up)
  const cells = new Set(piles.map((p) => `${Math.round(p.x)}:${Math.round(p.y)}`));
  const spatial =
    xs.length <= 14 &&
    ys.length <= 6 &&
    cells.size === piles.length &&
    xs.length * ys.length <= piles.length + 1 &&
    xs.length * 160 + (xs.length - 1) * 12 <= width;
  const corrections = plan.status === 'ok' ? new Map(plan.placement.corrections.map((c) => [c.id, c])) : new Map<string, Correction>();
  const setoutOf = new Map(setout.map((s) => [s.pile.id, s]));
  const steps = plan.status === 'ok' ? plan.steps : new Map<string, number>();

  return (
    <div ref={host} onMouseLeave={() => hover(null)}>
      <div
        className="grid gap-3"
        style={{ gridTemplateColumns: spatial ? `repeat(${xs.length}, minmax(0, 1fr))` : 'repeat(auto-fill, minmax(165px, 1fr))' }}
      >
        {piles.map((p, i) => {
          const so = setoutOf.get(p.id);
          const order = so ? 60 + so.order : (steps.get(p.id) ?? 100 + i);
          const style = spatial ? { gridColumn: xs.indexOf(Math.round(p.x)) + 1, gridRow: ys.indexOf(Math.round(p.y)) + 1 } : { order };
          return (
            <div key={p.id} style={style} onMouseEnter={() => hover(p.id)} className="flex">
              <div className="w-full [&>div]:h-full">
                {so ? (
                  <SetoutCard step={so} piles={piles} />
                ) : (
                  <MoveCard pile={p} c={corrections.get(p.id)} step={steps.get(p.id)} piles={piles} measured={plan.measured} tol={tol} />
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Notes({ plan }: { plan: Plan }) {
  const { t } = useTranslation('fieldwork');
  const tol = useProject((s) => s.fieldwork.tolerance);
  if (plan.status !== 'ok') return null;
  const shift = Math.hypot(plan.placement.transform.t.x, plan.placement.transform.t.y);
  return (
    <div className="space-y-2.5">
      {plan.moves.length > 0 && <Note>{t('movePlan.notes.afterMoving')}</Note>}
      {plan.moves.length > 0 &&
        (plan.moves.length === plan.lowerBound ? (
          <Note tone="ok">{t('movePlan.notes.lowerBound', { count: plan.lowerBound })}</Note>
        ) : plan.placement.proven ? (
          <Note tone="ok">{t('movePlan.notes.proven')}</Note>
        ) : (
          <Note>{t('movePlan.notes.notFinished')}</Note>
        ))}
      {shift > 3 * tol && <Note>{t('movePlan.notes.ownFrame')}</Note>}
      {plan.extraMovesFromPins > 0 && <Note tone="warn">{t('movePlan.notes.pinsAdd', { count: plan.extraMovesFromPins })}</Note>}
    </div>
  );
}

function NumbersTable({ plan, piles }: { plan: Plan; piles: readonly Pile[] }) {
  const { t } = useTranslation('fieldwork');
  if (plan.status !== 'ok') return null;
  const tol = useProject.getState().fieldwork.tolerance;
  return (
    <Collapsible>
      <CollapsibleTrigger className="group flex items-center gap-1 text-sm text-muted-foreground">
        <ChevronDown className="size-4 transition-transform group-data-[state=open]:rotate-180" /> {t('movePlan.numbers.title')}
      </CollapsibleTrigger>
      <CollapsibleContent>
        <table className="mt-2 w-full text-sm">
          <thead className="text-left text-xs text-muted-foreground uppercase">
            <tr>
              <th className="py-1 font-medium">{t('movePlan.numbers.pile')}</th>
              <th className="font-medium">ΔX</th>
              <th className="font-medium">ΔY</th>
              <th className="font-medium">{t('movePlan.numbers.offset')}</th>
            </tr>
          </thead>
          <tbody className="font-mono">
            {[...plan.placement.corrections]
              .sort((a, b) => b.offset - a.offset)
              .map((c) => (
                <tr key={c.id} className={cn('border-t', needsMove(c.offset, tol) ? 'text-move' : 'text-ok')}>
                  <td className="py-1.5 font-sans font-semibold text-foreground">{pileLabel(piles, c.id)}</td>
                  <td>{sfmt(c.dx)}</td>
                  <td>{sfmt(c.dy)}</td>
                  <td className="font-semibold">{fmt(c.offset)}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </CollapsibleContent>
    </Collapsible>
  );
}

export function MovePlanCard() {
  const { t } = useTranslation('fieldwork');
  const { plan, piles, setout } = useFieldwork();
  return (
    <Card className="gap-4 py-4">
      <CardHeader className="px-4">
        <CardTitle>{t('movePlan.title')}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 px-4">
        <Summary plan={plan} piles={piles} />
        {plan.status === 'ok' && (
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-full bg-move" /> {t('movePlan.legend.stakeNow')}
            </span>
            <span>{t('movePlan.legend.design')}</span>
            <span className="flex items-center gap-1.5">
              <span className="size-3 rounded-full border border-dashed border-ok bg-ok/10" /> {t('movePlan.legend.tolerance')}
            </span>
            <span>{t('movePlan.legend.orientation')}</span>
          </div>
        )}
        <CardsGrid plan={plan} piles={piles} setout={setout} />
        <AfterMoving />
        <Notes plan={plan} />
        <NumbersTable plan={plan} piles={piles} />
      </CardContent>
    </Card>
  );
}

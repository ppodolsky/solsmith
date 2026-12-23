import { Check } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { needsMove, type Correction, type Pile } from '@buildkit/pile-field';
import { Button } from '@/components/ui/button';
import { fmt } from '@/lib/format';
import { cn } from '@/lib/utils';
import { MiniMap, MoveDiagram } from '../piles/cards';
import { useProject } from '@/project/store';
import { drawing } from '../model/actions';
import { sideNames } from './helpers';

/** Where one measured pile is and how to move it, with a tick for when it is done. */
export function MoveCard({
  pile,
  c,
  step,
  piles,
  measured,
  tol,
}: {
  pile: Pile;
  c: Correction | undefined;
  step?: number;
  piles: readonly Pile[];
  measured: readonly Pile[];
  tol: number;
}) {
  const { t } = useTranslation(['fieldwork', 'common']);
  const pinned = useProject((s) => s.fieldwork.pinned.includes(pile.id));
  const moved = useProject((s) => s.fieldwork.moved?.includes(pile.id) ?? false);
  const { togglePin, toggleMoved } = drawing;
  const moving = c ? needsMove(c.offset, tol) : false;
  // sides are named after the measured piles at the field's edges (not a pile set out beyond them)
  const sides = sideNames(measured);
  return (
    <div
      className={cn(
        'flex flex-col gap-2 rounded-lg border bg-card p-2.5',
        moved
          ? 'opacity-70 shadow-[inset_0_3px_0_var(--ok)]'
          : moving
            ? 'border-move/45 shadow-[inset_0_3px_0_var(--move)]'
            : c
              ? 'shadow-[inset_0_3px_0_var(--ok)]'
              : '',
      )}
    >
      <div className="flex flex-wrap items-center gap-2">
        {step != null && <span className="grid size-6 place-items-center rounded-full bg-move text-xs font-bold text-white">{step}</span>}
        <span className="font-mono font-bold">{pile.label}</span>
        <MiniMap piles={piles} highlight={[pile.id]} tone={moving ? 'var(--move)' : 'var(--ok)'} className="ml-auto" />
        {c && (
          <span
            className={cn('w-full font-mono text-xs font-semibold', moving ? (c.offset <= 3 * tol ? 'text-warn' : 'text-err') : 'text-ok')}
          >
            {moving ? '' : '✓ '}
            {fmt(c.offset)} {t('common:mm')}
          </span>
        )}
      </div>
      {c ? (
        <>
          {/* phones: only the piles to move get a drawing, and not a screen-high one */}
          <div className={cn('mx-auto w-full max-w-52', !moving && 'max-sm:hidden')}>
            <MoveDiagram dx={c.dx} dy={c.dy} offset={c.offset} tolerance={tol} moving={moving} />
          </div>
          <div className="space-y-0.5 text-sm sm:min-h-[2.6em]">
            {!moving && <div className="text-ok">{t('movePlan.move.within')}</div>}
            {moving && Math.abs(c.dx) >= 0.5 && (
              <div>
                <span className="inline-block w-5 font-bold text-move">{c.dx > 0 ? '→' : '←'}</span>
                <b className="font-mono">{fmt(Math.abs(c.dx))}</b> {t('common:mm')}{' '}
                <span className="text-xs text-muted-foreground">{t('movePlan.move.toward', { side: sides[c.dx > 0 ? 'x+' : 'x-'] })}</span>
              </div>
            )}
            {moving && Math.abs(c.dy) >= 0.5 && (
              <div>
                <span className="inline-block w-5 font-bold text-move">{c.dy > 0 ? '↑' : '↓'}</span>
                <b className="font-mono">{fmt(Math.abs(c.dy))}</b> {t('common:mm')}{' '}
                <span className="text-xs text-muted-foreground">{t('movePlan.move.toward', { side: sides[c.dy > 0 ? 'y+' : 'y-'] })}</span>
              </div>
            )}
          </div>
        </>
      ) : (
        <div className="py-6 text-center text-sm text-muted-foreground">{t('movePlan.move.noPlan')}</div>
      )}
      {pile.shared && <div className="text-xs font-semibold text-primary">{t('movePlan.move.shared')}</div>}
      {(moving || moved) && (
        <Button
          size="sm"
          variant={moved ? 'outline' : 'default'}
          className={cn('w-full', moved && 'border-ok/60 text-ok')}
          aria-pressed={moved}
          onClick={() => toggleMoved(pile.id)}
        >
          <Check /> {moved ? t('movePlan.move.moved') : t('movePlan.move.movedIt')}
        </Button>
      )}
      <button
        className={cn(
          'mt-auto rounded-full border px-2 py-0.5 text-xs',
          pinned ? 'border-primary bg-primary/10 text-primary' : 'text-muted-foreground hover:border-primary hover:text-primary',
        )}
        onClick={() => togglePin(pile.id)}
        title={t('movePlan.move.pinTitle')}
      >
        {pinned ? t('movePlan.move.pinned') : t('movePlan.move.pin')}
      </button>
    </div>
  );
}

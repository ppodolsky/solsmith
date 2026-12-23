import { Trans, useTranslation } from 'react-i18next';
import { simpleFraction, type Pile, type SetoutStep } from '@buildkit/pile-field';
import { fmt } from '@/lib/format';
import { MiniMap, StringDiagram, SwingDiagram } from '../drawing/cards';

const mono = { b: <b className="font-mono" /> };

/** How to set out one pile from piles already in place. */
export function SetoutCard({ step, piles }: { step: SetoutStep; piles: readonly Pile[] }) {
  const { t } = useTranslation('fieldwork');
  const { pile, instruction: ins, order } = step;
  const fraction = ins?.kind === 'string' ? simpleFraction(ins.t) : null;
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-dashed bg-card p-2.5 shadow-[inset_0_3px_0_var(--primary)]">
      <div className="flex items-center gap-2">
        <span
          className="grid size-6 place-items-center rounded-full border border-primary text-xs font-bold text-primary"
          title={t('movePlan.setout.orderTitle')}
        >
          {order}
        </span>
        <span className="font-mono font-bold">{pile.label}</span>
        <MiniMap piles={piles} highlight={[pile.id]} className="ml-auto" />
        <span className="text-xs font-semibold text-primary">{t('setTag')}</span>
      </div>
      {ins?.kind === 'string' && (
        <>
          <div className="mx-auto w-full max-w-52">
            <StringDiagram from={ins.from.label} to={ins.to.label} offset={ins.offset} t={ins.t} />
          </div>
          <div className="text-sm">
            <Trans
              t={t}
              i18nKey="movePlan.setout.onString"
              values={{ from: ins.from.label, to: ins.to.label, offset: fmt(ins.offset, 0) }}
              components={mono}
            />
            <span className="text-xs text-muted-foreground">
              {' '}
              {fraction
                ? t('movePlan.setout.fraction', {
                    fraction: t(`movePlan.setout.fractions.${fraction}`),
                    from: ins.from.label,
                    to: ins.to.label,
                  })
                : t('movePlan.setout.rest', { rest: fmt(ins.rest, 0), to: ins.to.label })}
            </span>
          </div>
        </>
      )}
      {ins?.kind === 'swing' && (
        <>
          <div className="mx-auto w-full max-w-52">
            <SwingDiagram a={ins.a} b={ins.b} p={pile} da={ins.da} db={ins.db} labels={[ins.a.label, ins.b.label, pile.label]} />
          </div>
          <div className="text-sm">
            <Trans
              t={t}
              i18nKey="movePlan.setout.swing"
              values={{ da: fmt(ins.da, 0), a: ins.a.label, db: fmt(ins.db, 0), b: ins.b.label }}
              components={mono}
            />
            <span className="text-xs text-muted-foreground">
              {' '}
              {t(`movePlan.setout.crossing.${ins.side}`, { a: ins.a.label, b: ins.b.label })}
            </span>
          </div>
        </>
      )}
      {!ins && <div className="py-4 text-sm text-muted-foreground">{t('movePlan.setout.noRefs')}</div>}
      <div className="mt-auto text-xs font-semibold text-primary">{t('movePlan.setout.after')}</div>
    </div>
  );
}

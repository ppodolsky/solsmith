import { CircleAlert, CircleCheck, Info } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { AirReport, ClosedSpace } from '@buildkit/framing';
import { FoldCard } from '@/components/fold';
import { Button } from '@/components/ui/button';
import { doing } from '@/project/store';
import { Asked } from '../heat/LossesCard';
import { useUnits, type ProjectUnits } from '../model/derived';

const LOOK = {
  ok: { Icon: CircleCheck, look: 'text-ok' },
  open: { Icon: CircleCheck, look: 'text-ok' },
  less: { Icon: CircleAlert, look: 'text-err' },
  advice: { Icon: Info, look: 'text-muted-foreground' },
  later: { Icon: Info, look: 'text-muted-foreground' },
} as const;

/** Spaces nobody lives in, that rot when no air goes through: whether it does, and what to add. */
export function ClosedCard({ r }: { r: AirReport }) {
  const { t } = useTranslation('air');
  const u = useUnits();
  if (!r.closed.length) return null;
  const isMissing = r.closed.some((c) => c.state === 'less');
  return (
    <FoldCard title={t('closed.title')} note={t(isMissing ? 'closed.add' : 'closed.good')} startsOpen={isMissing}>
      <ul className="space-y-3">
        {r.closed.map((c) => {
          const { Icon, look } = LOOK[c.state];
          return (
            <li key={c.kind} className="flex gap-2">
              <Icon className={`mt-0.5 size-4 shrink-0 ${look}`} />
              <div className="min-w-0 space-y-1.5">
                <p>
                  <span className="font-medium">{t(`closed.${c.kind}.name`)}.</span> <Told c={c} u={u} />{' '}
                  <span className="text-xs text-muted-foreground">
                    <Asked by={c.want.refs[0]!} />
                  </span>
                </p>
                {c.kind === 'crawl' && c.add.length > 0 && (
                  <Button size="sm" onClick={() => doing.now('crawlVents', r.key)}>
                    {t('do.crawl', { count: c.add.length })}, {u.bare(c.grille.d)} × {u.len(c.grille.d2)}
                  </Button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </FoldCard>
  );
}

function Told({ c, u }: { c: ClosedSpace; u: ProjectUnits }) {
  const { t } = useTranslation('air');
  if (c.kind === 'crawl') {
    const said = { has: u.area(c.has), need: u.area(c.want.free) };
    return t(`closed.crawl.${c.state === 'less' || c.state === 'ok' ? c.state : 'open'}`, said);
  }
  if (c.kind === 'attic') return t('closed.attic.later', { slot: u.atLeast(c.slot), high: u.area(c.high) });
  const said = { gap: u.thick(c.gap), need: u.thick(c.want.gap) };
  if (c.state === 'advice') return t('closed.facade.advice', said);
  return t(`closed.${c.kind}.${c.state}`, said);
}

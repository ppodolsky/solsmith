import { ArrowRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { fmt } from '@/lib/format';
import { useTakeoff, useUnits } from '../model/derived';
import { VerdictLink } from '../loads/VerdictBlock';
import { useEditor } from '../model/editor';
import { Section } from '../ui';

/** Totals at a glance, on the way to the order. */
export function SummaryCard() {
  const { t } = useTranslation(['framing', 'loads']);
  const take = useTakeoff();
  const u = useUnits();
  const pieces = take.sticks.reduce((s, x) => s + x.count, 0) - take.piles;
  const hardware = take.parts.reduce((s, x) => s + x.count, 0);
  if (!pieces && !take.panels.length && !take.piles && !hardware) return null;
  return (
    <Section
      title={t('summary.title')}
      action={
        <div className="flex gap-2">
          <Button asChild variant="outline" size="sm">
            <Link to="/modeling/loads">{t('loads:open')}</Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link to="/modeling/order">
              {t('summary.order')} <ArrowRight />
            </Link>
          </Button>
        </div>
      }
    >
      <dl className="grid grid-cols-3 gap-2 text-sm">
        {(
          [
            [t('summary.pieces'), pieces && fmt(pieces, 0)],
            [t('summary.net'), take.timberNet && u.volume(take.timberNet)],
            [t('summary.bought'), take.timberBought && u.volume(take.timberBought)],
            [t('summary.steel'), take.steelBought && u.mass(take.steelBought)],
            [t('summary.piles'), take.piles && fmt(take.piles, 0)],
            [t('summary.hardware'), hardware && fmt(hardware, 0)],
          ] as const
        )
          .filter(([, v]) => v)
          .map(([k, v]) => (
            <div key={k}>
              <dt className="text-xs text-muted-foreground">{k}</dt>
              <dd className="font-mono font-medium">{v}</dd>
            </div>
          ))}
      </dl>
      <VerdictLink />
      {take.oversize.length > 0 && (
        <button
          className="text-left text-xs font-medium text-err underline underline-offset-2"
          onClick={() => useEditor.getState().select(take.oversize)}
        >
          {t('order.oversize', { count: take.oversize.length })}
        </button>
      )}
    </Section>
  );
}

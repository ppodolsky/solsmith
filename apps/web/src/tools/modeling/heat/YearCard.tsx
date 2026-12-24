import { useTranslation } from 'react-i18next';
import type { HeatReport } from '@buildkit/framing';
import { Fold } from '@/components/fold';
import { fmt } from '@/lib/format';
import { Section } from '../ui';
import { months } from './axis';
import { MonthBars } from './charts';
import { NumberTable } from './NumberTable';
import { useHeatUnits } from './report';

/** What the heating gives every month, and all the numbers behind it. */
export function YearCard({ r }: { r: HeatReport }) {
  const { t } = useTranslation('heat');
  const units = useHeatUnits(r.code);
  const long = months('long');
  const short = months('short');
  const pump = r.ground?.last;
  const n = (v: number) => fmt(v, 0);
  const cols = [
    'lost',
    'sun',
    'own',
    'heating',
    ...(r.electricity.air || pump ? (['electricity'] as const) : []),
    ...(pump ? (['factor', 'liquid'] as const) : []),
  ] as const;
  const cell = (c: (typeof cols)[number], m: number): string => {
    if (c === 'electricity') return n((pump?.electricity[m] ?? 0) + r.air.electricity[m]!);
    if (c === 'factor') return fmt(pump!.factor[m]!, 1);
    if (c === 'liquid') return units.temp(pump!.liquid[m]!);
    return n(r.months[m]![c]);
  };
  return (
    <Section title={t('year.title')} action={<span className="text-xs text-muted-foreground">{units.field('energy').unit}</span>}>
      <MonthBars
        label={t('year.title')}
        values={r.months.map((m) => m.heating)}
        read={(m) => {
          const { lost, sun, own, heating } = r.months[m]!;
          const name = long[m]!.replace(/^./, (c) => c.toUpperCase());
          return `${t('year.read', { month: name, heating: units.energy(heating) })} (${t('year.more', { lost: n(lost), sun: n(sun), own: n(own) })})`;
        }}
      />
      <Fold title={t('year.table')}>
        <NumberTable
          head={[t('year.col.month'), ...cols.map((c) => t(`year.col.${c}`))]}
          rows={short.map((name, m) => ({ name, cells: cols.map((c) => cell(c, m)) }))}
        />
      </Fold>
    </Section>
  );
}

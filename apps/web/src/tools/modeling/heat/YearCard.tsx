import { useTranslation } from 'react-i18next';
import type { HeatReport } from '@buildkit/framing';
import { Fold } from '@/components/fold';
import { fmt } from '@/lib/format';
import { Section } from '../ui';
import { months } from './axis';
import { MonthBars } from './charts';
import { useHeatUnits } from './report';

/** What the heating gives every month, and all the numbers behind it. */
export function YearCard({ r }: { r: HeatReport }) {
  const { t } = useTranslation('heat');
  const units = useHeatUnits(r.code);
  const long = months('long');
  const short = months('short');
  const pump = r.ground?.last;
  const n = (v: number) => fmt(v, 0);
  const cols = ['lost', 'sun', 'own', 'heating', ...(pump ? (['electricity', 'factor', 'liquid'] as const) : [])] as const;
  const cell = (c: (typeof cols)[number], m: number): string => {
    if (c === 'electricity') return n(pump!.electricity[m]!);
    if (c === 'factor') return fmt(pump!.factor[m]!, 1);
    if (c === 'liquid') return units.temp(pump!.liquid[m]!);
    return n(r.months[m]![c]);
  };
  return (
    <Section title={t('year.title')} action={<span className="text-xs text-muted-foreground">{t('unit.kWh')}</span>}>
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
        <div className="-mx-4 overflow-x-auto px-4">
          <table className="w-full text-right text-xs">
            <thead>
              <tr className="border-b text-muted-foreground">
                <th className="py-1.5 text-left font-medium">{t('year.col.month')}</th>
                {cols.map((c) => (
                  <th key={c} className="py-1.5 pl-3 font-medium">
                    {t(`year.col.${c}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="font-mono">
              {short.map((name, m) => (
                <tr key={name} className="border-b last:border-0">
                  <th scope="row" className="py-1 text-left font-sans font-normal">
                    {name}
                  </th>
                  {cols.map((c) => (
                    <td key={c} className="py-1 pl-3 whitespace-nowrap">
                      {cell(c, m)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Fold>
    </Section>
  );
}

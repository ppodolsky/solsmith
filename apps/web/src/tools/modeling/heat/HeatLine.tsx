import { useTranslation } from 'react-i18next';
import type { FramingModel } from '@buildkit/framing';
import { heatIn, partsOf, useHeatUnits, useHolds, usePartName } from './report';

/** For a dialog: how warm a house would be as it is chosen now. */
export function HeatLine({ model, house }: { model: FramingModel | null; house: string | undefined }) {
  const { t } = useTranslation('framing');
  const r = model && house ? heatIn(model, house) : null;
  const units = useHeatUnits(r && typeof r !== 'string' ? r.code : null);
  const holds = useHolds(units);
  const nameOf = usePartName();
  if (r === 'noPlace') return <p className="text-sm text-muted-foreground">{t('house.fitNoPlace')}</p>;
  if (!r || typeof r === 'string') return null;
  const parts = partsOf(r.faces);
  return (
    <div className="space-y-1 rounded-lg bg-muted/60 px-3 py-2 text-sm" aria-live="polite">
      <p className="font-medium">{t('house.result', { peak: units.power(r.peak), year: units.energy(r.year) })}</p>
      <ul className="flex flex-wrap gap-x-4 text-xs">
        {parts.map((p) => (
          <li key={p.key} className={p.worst.holds ? undefined : 'font-medium text-err'}>
            {nameOf(p, parts)} <span className="font-mono">{holds(p.worst.r, p.worst.want)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

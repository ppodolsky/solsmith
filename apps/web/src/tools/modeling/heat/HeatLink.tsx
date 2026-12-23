import { ArrowRight, Thermometer } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { cn } from '@/lib/utils';
import { LOOK } from './AnswerCard';
import { useHeat, useHeatUnits } from './report';

/** One line for the Design tab: whether the house is warm, or what it takes to know. */
export function HeatLink() {
  const { t } = useTranslation('heat');
  const r = useHeat();
  const units = useHeatUnits(typeof r === 'string' ? null : r.code);
  if (r === 'noHouse') return null;
  const look = r === 'noPlace' ? null : LOOK[r.verdict];
  const Icon = look?.Icon ?? Thermometer;
  return (
    <Link
      to="/modeling/heat"
      className={cn('flex items-center gap-2 rounded-md border px-3 py-2 text-sm font-medium', look ? look.box : 'hover:bg-accent')}
    >
      <Icon className={cn('size-4 shrink-0', look ? look.text : 'text-muted-foreground')} />
      <span className="min-w-0 flex-1">
        {r === 'noPlace' ? t('link.noPlace') : t(`link.${r.verdict}`, { peak: units.power(r.peak), year: units.energy(r.year) })}
      </span>
      <ArrowRight className="size-4 shrink-0 text-muted-foreground" />
    </Link>
  );
}

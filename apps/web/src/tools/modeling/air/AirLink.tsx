import { ArrowRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { cn } from '@/lib/utils';
import { VERDICT_LOOK } from '../loads/VerdictBlock';
import { useUnits } from '../model/derived';
import { useAir } from './report';

/** One line for the Heat tab: whether the house has enough fresh air. */
export function AirLink({ house }: { house: string }) {
  const { t } = useTranslation('air');
  const u = useUnits();
  const r = useAir(house);
  if (!r) return null;
  const { Icon, text, box } = VERDICT_LOOK[r.ok ? 'go' : 'no'];
  return (
    <Link to="/modeling/air" className={cn('flex items-center gap-2 rounded-md border px-3 py-2 text-sm font-medium', box)}>
      <Icon className={cn('size-4 shrink-0', text)} />
      <span className="min-w-0 flex-1">{t(r.ok ? 'link.ok' : 'link.bad', { flow: u.flow(r.has) })}</span>
      <ArrowRight className="size-4 shrink-0 text-muted-foreground" />
    </Link>
  );
}

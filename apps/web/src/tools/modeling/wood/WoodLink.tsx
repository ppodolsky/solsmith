import { ArrowRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { cn } from '@/lib/utils';
import { VERDICT_LOOK } from '../loads/VerdictBlock';
import { useProtection, useWoodWords } from './words';

/** One line for the Design tab: what the wood takes, or what is wrong with it. */
export function WoodLink() {
  const { t } = useTranslation('wood');
  const p = useProtection();
  const [worst] = p.problems;
  const list = useWoodWords().amounts(p);
  if (!worst && !(p.on && list)) return null;
  const { Icon, text, box } = VERDICT_LOOK[worst ? 'no' : 'go'];
  const count = p.problems.reduce((s, x) => s + (x.kind === worst?.kind ? x.ids.length : 0), 0);
  return (
    <Link
      to="/modeling/order"
      state={{ to: 'wood' }}
      className={cn('flex items-center gap-2 rounded-md border px-3 py-2 text-sm font-medium', box)}
    >
      <Icon className={cn('size-4 shrink-0', text)} />
      <span className="min-w-0 flex-1">{worst ? t(`link.${worst.kind}`, { count }) : t('link.ok', { list: list! })}</span>
      <ArrowRight className="size-4 shrink-0 text-muted-foreground" />
    </Link>
  );
}

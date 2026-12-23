import './strings';
import { ChevronDown, TriangleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { isPileMaterial, type MaterialKind } from '@buildkit/framing';
import { NativeSelect } from '@/components/native-select';
import { cn } from '@/lib/utils';
import { useMaterials, useUnits } from './model/derived';
import { grouped } from './model/groups';
import { find } from './model/store';

/** Said wherever quantities are shown: this tool counts, it does not check strength. */
export function NotStructural({ className, children }: { className?: string; children?: ReactNode }) {
  const { t } = useTranslation('framing');
  return (
    <div role="note" className={cn('flex gap-2 rounded-lg border border-warn/50 bg-warn/10 px-3 py-2 text-xs leading-relaxed', className)}>
      <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warn" />
      <p>{children ?? t('notStructural')}</p>
    </div>
  );
}

export function Section({ title, action, children }: { title: ReactNode; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="space-y-3 rounded-xl border bg-card p-4 text-card-foreground shadow-sm">
      <div className="flex min-h-7 items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/** Something not everybody needs, one tap away. */
export function Fold({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <details className="group text-sm">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 py-1 font-medium [&::-webkit-details-marker]:hidden">
        <span className="min-w-0">{title}</span>
        <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
      </summary>
      <div className="space-y-3 pt-2 pb-1">{children}</div>
    </details>
  );
}

/** Picks a material on offer, or with `piles` a pile; `none` adds an empty choice with that label. */
export function MaterialSelect({
  kinds,
  value,
  onValue,
  none,
  piles = false,
  ...rest
}: {
  kinds: readonly MaterialKind[];
  value: string | null;
  onValue: (id: string | null) => void;
  none?: string;
  piles?: boolean;
  id?: string;
  'aria-label'?: string;
}) {
  const { t } = useTranslation('framing');
  const u = useUnits();
  const offered = useMaterials();
  // a material from another preset stays visible while something uses it
  const current = value ? find(value) : undefined;
  const all = current && !offered.includes(current) ? [current, ...offered] : offered;
  const groups = grouped(all.filter((m) => m === current || (kinds.includes(m.kind) && isPileMaterial(m) === piles)));
  return (
    <NativeSelect className="[&>select]:font-sans" value={value ?? ''} onChange={(e) => onValue(e.target.value || null)} {...rest}>
      {(none != null || !value) && <option value="">{none ?? '—'}</option>}
      {groups.map(({ group, materials }) => {
        const options = materials.map((m) => (
          <option key={m.id} value={m.id}>
            {u.name(m)}
            {m.basis === 'typical' ? ` · ${t('basis.typicalShort')}` : ''}
          </option>
        ));
        return groups.length > 1 ? (
          <optgroup key={group} label={t(`kind.${group}`)}>
            {options}
          </optgroup>
        ) : (
          options
        );
      })}
    </NativeSelect>
  );
}

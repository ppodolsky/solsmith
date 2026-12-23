import './strings';
import { TriangleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { MaterialKind } from '@buildkit/framing';
import { NativeSelect } from '@/components/native-select';
import { cn } from '@/lib/utils';
import { useMaterials, useUnits } from './model/derived';
import { find } from './model/store';

/** Said wherever quantities are shown: this tool counts, it does not check strength. */
export function NotStructural({ className }: { className?: string }) {
  const { t } = useTranslation('framing');
  return (
    <div role="note" className={cn('flex gap-2 rounded-lg border border-warn/50 bg-warn/10 px-3 py-2 text-xs leading-relaxed', className)}>
      <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warn" />
      <p>{t('notStructural')}</p>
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

const KIND_ORDER: readonly MaterialKind[] = ['stick', 'sheet', 'cover', 'roll', 'slab'];

/** Picks a material on offer; `none` adds an empty choice with that label. */
export function MaterialSelect({
  kinds,
  value,
  onValue,
  none,
  ...rest
}: {
  kinds: readonly MaterialKind[];
  value: string | null;
  onValue: (id: string | null) => void;
  none?: string;
  id?: string;
  'aria-label'?: string;
}) {
  const { t } = useTranslation('framing');
  const u = useUnits();
  const offered = useMaterials();
  // a material from another preset stays visible while something uses it
  const current = value ? find(value) : undefined;
  const all = current && !offered.includes(current) ? [current, ...offered] : offered;
  return (
    <NativeSelect className="[&>select]:font-sans" value={value ?? ''} onChange={(e) => onValue(e.target.value || null)} {...rest}>
      {(none != null || !value) && <option value="">{none ?? '—'}</option>}
      {KIND_ORDER.filter((k) => kinds.includes(k)).map((k) => {
        const options = all
          .filter((m) => m.kind === k)
          .map((m) => (
            <option key={m.id} value={m.id}>
              {u.name(m)}
              {m.basis === 'typical' ? ` · ${t('basis.typicalShort')}` : ''}
            </option>
          ));
        return kinds.length > 1 ? (
          <optgroup key={k} label={t(`kind.${k}`)}>
            {options}
          </optgroup>
        ) : (
          options
        );
      })}
    </NativeSelect>
  );
}

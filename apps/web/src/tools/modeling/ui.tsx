import './strings';
import { TriangleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { isPad, isPileMaterial, type Material, type MaterialKind } from '@buildkit/framing';
import { NativeSelect } from '@/components/native-select';
import { useMaterials, useUnits } from './model/derived';
import { grouped } from './model/groups';
import { find } from '@/project/store';

/** Said wherever quantities are shown: this tool counts, an engineer says whether it is strong enough. */
export function NotStructural() {
  const { t } = useTranslation('framing');
  return (
    <p role="note" className="flex gap-2 px-4 text-sm">
      <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warn" /> {t('notStructural')}
    </p>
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

/** Picks a material on offer, or with `piles` a pile; `none` adds an empty choice with that label. */
export function MaterialSelect({
  kinds,
  value,
  onValue,
  none,
  piles = false,
  only,
  ...rest
}: {
  kinds: readonly MaterialKind[];
  value: string | null;
  onValue: (id: string | null) => void;
  none?: string;
  piles?: boolean;
  /** Which of these kinds. */
  only?: (m: Material) => boolean;
  id?: string;
  'aria-label'?: string;
}) {
  const { t } = useTranslation('framing');
  const u = useUnits();
  const offered = useMaterials();
  // a material from another preset stays visible while something uses it
  const current = value ? find(value) : undefined;
  const all = current && !offered.includes(current) ? [current, ...offered] : offered;
  // boards of terraces are no use for frames
  const isDeck = (m: Material) => m.kind === 'stick' && !!m.deck;
  // slabs that lie on the ground are not swapped for piles, which go into it
  const fits = only ?? ((m: Material) => isPad(m) === isPad(current) && (!isDeck(m) || (!!current && isDeck(current))));
  const groups = grouped(all.filter((m) => m === current || (kinds.includes(m.kind) && isPileMaterial(m) === piles && fits(m))));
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

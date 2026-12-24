import { Plus } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { invalidFields, massPerMetre, type Material } from '@buildkit/framing';
import { Fold } from '@/components/fold';
import { Button } from '@/components/ui/button';
import { useMaterials, useUnits } from '../model/derived';
import { doing } from '@/project/store';
import { grouped } from '../model/groups';
import { MaterialDialog } from './MaterialDialog';

/** The sizes on offer with where they come from, and the project's own materials. */
export function Materials({ canAdd = false }: { canAdd?: boolean }) {
  const { t } = useTranslation('framing');
  const u = useUnits();
  const materials = useMaterials();
  const [adding, setAdding] = useState(false);
  const from = (m: Material) => (m.basis === 'standard' ? m.source : t(`basis.${m.basis}`));

  return (
    <>
      <Fold title={t('materials.show', { count: materials.length })} lazy>
        <ul className="max-h-72 divide-y overflow-y-auto text-xs">
          {grouped(materials).map((g) => (
            <li key={g.group}>
              <h3 className="sticky top-0 bg-background py-1.5 text-xs font-semibold">{t(`kind.${g.group}`)}</h3>
              <ul className="divide-y">
                {g.materials.map((m) => (
                  <li key={m.id} className="py-1.5">
                    <div className="font-medium">{u.name(m)}</div>
                    <div className="text-muted-foreground">
                      {m.kind === 'stick' && `${stockText(m.stock.map(u.long))} · `}
                      {m.kind === 'stick' && massPerMetre(m) ? `${u.perMetre(massPerMetre(m)!)} · ` : ''}
                      {from(m)}
                    </div>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      </Fold>
      {canAdd && (
        <Button variant="outline" size="sm" onClick={() => setAdding(true)}>
          <Plus /> {t('materials.add')}
        </Button>
      )}
      {adding && (
        <MaterialDialog
          onClose={() => setAdding(false)}
          onAdd={(m) => {
            if (invalidFields(m).length) return;
            doing.now('material', m);
            setAdding(false);
          }}
        />
      )}
    </>
  );
}

/** Up to five lengths; a long run of them as "first … last". */
const stockText = (lengths: readonly string[]): string => (lengths.length > 5 ? `${lengths[0]} … ${lengths.at(-1)}` : lengths.join(' / '));

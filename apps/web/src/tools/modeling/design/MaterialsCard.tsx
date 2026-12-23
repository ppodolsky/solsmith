import { Plus } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { invalidFields, massPerMetre, type Material } from '@buildkit/framing';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { fmt } from '@/lib/format';
import { useMaterials, useUnits } from '../model/derived';
import { useFraming } from '../model/store';
import { grouped } from '../model/groups';
import { Section } from '../ui';
import { MaterialDialog } from './MaterialDialog';

/** The sizes on offer with where they come from, and the project's own materials. */
export function MaterialsCard() {
  const { t } = useTranslation('framing');
  const u = useUnits();
  const materials = useMaterials();
  const [adding, setAdding] = useState(false);
  const from = (m: Material) => (m.basis === 'standard' ? m.source : t(`basis.${m.basis}`));

  return (
    <Section
      title={t('materials.title')}
      action={
        <Button variant="outline" size="sm" onClick={() => setAdding(true)}>
          <Plus /> {t('materials.add')}
        </Button>
      }
    >
      <Collapsible>
        <CollapsibleTrigger asChild>
          <Button variant="link" size="sm" className="h-auto p-0">
            {t('materials.show', { count: materials.length })}
          </Button>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <ul className="mt-2 max-h-72 divide-y overflow-y-auto text-xs">
            {grouped(materials).map((g) => (
              <li key={g.group}>
                <h3 className="sticky top-0 bg-card py-1.5 text-xs font-semibold">{t(`kind.${g.group}`)}</h3>
                <ul className="divide-y">
                  {g.materials.map((m) => (
                    <li key={m.id} className="py-1.5">
                      <div className="font-medium">{u.name(m)}</div>
                      <div className="text-muted-foreground">
                        {m.kind === 'stick' && `${stockText(m.stock.map(u.long))} · `}
                        {m.kind === 'stick' && massPerMetre(m) ? `${t('materials.perMetre', { value: fmt(massPerMetre(m)!, 2) })} · ` : ''}
                        {from(m)}
                      </div>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </CollapsibleContent>
      </Collapsible>
      <p className="text-xs text-muted-foreground">{t('materials.hint')}</p>
      {adding && (
        <MaterialDialog
          onClose={() => setAdding(false)}
          onAdd={(m) => {
            if (invalidFields(m).length) return;
            useFraming.getState().addMaterial(m);
            setAdding(false);
          }}
        />
      )}
    </Section>
  );
}

/** Up to five lengths; a long run of them as "first … last". */
const stockText = (lengths: readonly string[]): string => (lengths.length > 5 ? `${lengths[0]} … ${lengths.at(-1)}` : lengths.join(' / '));

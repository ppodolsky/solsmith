import { BookmarkPlus, Pencil, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BUILT_IN, ownPresetFrom, PRESETS, type BuiltInId, type OwnPreset } from '@buildkit/framing';
import { Field } from '@/components/field';
import { NativeSelect } from '@/components/native-select';
import { Button } from '@/components/ui/button';
import { uid } from '@/lib/id';
import { useCurrency, useMaterialLanguage, usePreset } from '../model/derived';
import { nameOf, idOf, presetById, usePresets } from '../model/presets';
import { useSurroundings } from '../model/surroundings';
import { PresetDialog } from './PresetDialog';

/** Whose standard sizes there are to buy: a country's, or the user's own version of one. */
export function Sizes({ onChoose, canDelete = false }: { onChoose: (to: BuiltInId | OwnPreset) => void; canDelete?: boolean }) {
  const { t } = useTranslation('framing');
  const lang = useMaterialLanguage();
  const { own, save, remove } = usePresets();
  const { preset: current, customMaterials } = useSurroundings();
  const preset = usePreset();
  const currency = useCurrency();
  const [editing, setEditing] = useState<OwnPreset | null>(null);

  const mine = typeof current === 'string' ? null : current;
  // a project may carry a preset this device does not have, or an older copy of one
  const listed = mine && !own.some((p) => p.id === mine.id) ? [...own, mine] : own;

  const pick = (id: string) => {
    const to = presetById(id) ?? mine;
    if (to) onChoose(to);
  };
  const saveOwn = (p: OwnPreset) => {
    save(p);
    onChoose(p);
    setEditing(null);
  };
  const drop = (p: OwnPreset) => {
    if (!confirm(t('preset.confirmDelete', { name: p.name }))) return;
    remove(p.id);
    onChoose(p.base);
  };

  return (
    <>
      <Field label={t('preset.title')} htmlFor="e-sizes">
        <NativeSelect id="e-sizes" className="[&>select]:font-sans" value={idOf(current)} onChange={(e) => pick(e.target.value)}>
          <optgroup label={t('preset.builtIn')}>
            {BUILT_IN.map((id) => (
              <option key={id} value={id}>
                {PRESETS[id].name[lang]}
              </option>
            ))}
          </optgroup>
          {listed.length > 0 && (
            <optgroup label={t('preset.mine')}>
              {listed.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </optgroup>
          )}
        </NativeSelect>
        <p className="text-xs text-muted-foreground">
          {[
            ...(mine ? [t('preset.basedOn', { name: PRESETS[mine.base].name[lang] })] : []),
            t(`preset.units.${preset.units}`),
            currency,
            `${t('preset.grade')}: ${preset.grade[lang]}`,
          ].join(' · ')}
        </p>
      </Field>
      <div className="flex flex-wrap gap-2">
        {mine && (
          <Button variant="outline" size="sm" onClick={() => setEditing(mine)}>
            <Pencil /> {t('preset.edit')}
          </Button>
        )}
        <Button
          variant="outline"
          size="sm"
          onClick={() =>
            setEditing(ownPresetFrom(current, uid('p-'), t('preset.copyName', { name: nameOf(current, lang) }), customMaterials))
          }
        >
          <BookmarkPlus /> {t('preset.saveAs')}
        </Button>
        {canDelete && mine && own.some((p) => p.id === mine.id) && (
          <Button variant="ghost" size="sm" className="text-destructive" onClick={() => drop(mine)}>
            <Trash2 /> {t('preset.delete')}
          </Button>
        )}
      </div>
      {editing && <PresetDialog key={editing.id} initial={editing} onClose={() => setEditing(null)} onSave={saveOwn} />}
    </>
  );
}

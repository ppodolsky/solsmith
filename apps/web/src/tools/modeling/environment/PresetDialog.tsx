import { Plus, RotateCcw, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  DEFAULT_PARTS,
  DEFAULT_SPACINGS,
  findMaterial,
  materialName,
  PRESETS,
  presetOf,
  PRICED_BY,
  resetPreset,
  suits,
  type Material,
  type OwnPreset,
  type PresetDefaults,
} from '@buildkit/framing';
import { Field } from '@/components/field';
import { NativeSelect } from '@/components/native-select';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { LengthInput } from '../LengthInput';
import { useMaterialLanguage, usePriceUnit } from '../model/derived';
import { Choice, FormDialog, Part } from '../design/form';
import { MaterialDialog } from './MaterialDialog';

/** Changes an own preset: what parts start with, which sizes are offered, units and currency. */
export function PresetDialog({ initial, onClose, onSave }: { initial: OwnPreset; onClose: () => void; onSave: (p: OwnPreset) => void }) {
  const { t } = useTranslation('framing');
  const lang = useMaterialLanguage();
  const priceUnit = usePriceUnit();
  const [p, setP] = useState(initial);
  const [adding, setAdding] = useState(false);
  const set = (patch: Partial<OwnPreset>) => setP((o) => ({ ...o, ...patch }));
  const base = PRESETS[p.base];
  const used = presetOf(p);
  const inUse = new Set(DEFAULT_PARTS.map((part) => used.defaults[part]));
  const setDefault = (patch: Partial<PresetDefaults>) => set({ defaults: { ...p.defaults, ...patch } });
  const name = (m: Material) => materialName(m, lang, p.units);
  const toggle = (id: string) => set({ hidden: p.hidden.includes(id) ? p.hidden.filter((x) => x !== id) : [...p.hidden, id] });
  const removeAdded = (id: string) => set({ added: p.added.filter((m) => m.id !== id) });

  return (
    <>
      <FormDialog
        title={t('preset.dialog.title')}
        description={t('preset.dialog.description', { name: base.name[lang] })}
        error={p.name.trim() ? null : t('preset.dialog.needsName')}
        submit={t('preset.dialog.save')}
        onSubmit={() => onSave({ ...p, name: p.name.trim() })}
        onClose={onClose}
      >
        <Part title={t('preset.dialog.general')}>
          <Field label={t('preset.dialog.name')} htmlFor="p-name">
            <Input id="p-name" value={p.name} maxLength={60} onChange={(e) => set({ name: e.target.value })} />
          </Field>
          <Choice
            id="p-units"
            label={t('preset.dialog.units')}
            value={p.units}
            onValue={(units) => set({ units })}
            options={(['mm', 'ftin'] as const).map((u) => ({ value: u, label: t(`preset.units.${u}`) }))}
          />
          <Field label={t('settings.currency')} htmlFor="p-currency">
            <Input id="p-currency" value={p.currency} maxLength={8} onChange={(e) => set({ currency: e.target.value })} />
          </Field>
          <Choice
            id="p-price"
            label={t('preset.dialog.priceUnit')}
            value={p.priceUnit}
            onValue={(unit) => set({ priceUnit: unit })}
            options={PRICED_BY.stick.map((u) => ({ value: u, label: priceUnit(u) }))}
          />
          <Field label={t('preset.dialog.grade')} htmlFor="p-grade">
            <Input
              id="p-grade"
              value={p.grade ?? base.grade[lang]}
              maxLength={40}
              onChange={(e) => set({ grade: e.target.value === base.grade[lang] ? null : e.target.value })}
            />
          </Field>
        </Part>
        <Part title={t('preset.dialog.defaults')}>
          {DEFAULT_PARTS.map((part) => {
            const optional = part === 'counterBatten' || part === 'fascia';
            return (
              <Field key={part} label={t(`preset.part.${part}`)} htmlFor={`p-${part}`}>
                <NativeSelect
                  className="[&>select]:font-sans"
                  id={`p-${part}`}
                  value={used.defaults[part] ?? ''}
                  onChange={(e) => setDefault({ [part]: e.target.value || null })}
                >
                  {optional && <option value="">{t('none')}</option>}
                  {used.materials
                    .filter((m) => suits(part, m))
                    .map((m) => (
                      <option key={m.id} value={m.id}>
                        {name(m)}
                      </option>
                    ))}
                </NativeSelect>
              </Field>
            );
          })}
          {DEFAULT_SPACINGS.map((k) => (
            <Field key={k} label={`${t(`preset.part.${k}`)}${p.units === 'mm' ? `, ${t('mm')}` : ''}`} htmlFor={`p-${k}`}>
              <LengthInput
                id={`p-${k}`}
                units={p.units}
                value={used.defaults[k]}
                min={50}
                max={3000}
                digits={1}
                onValue={(v) => v != null && setDefault({ [k]: v })}
              />
            </Field>
          ))}
        </Part>
        <fieldset className="space-y-2">
          <legend className="mb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{t('preset.dialog.sizes')}</legend>
          <p className="text-xs text-muted-foreground">{t('preset.dialog.sizesHint')}</p>
          <ul className="max-h-64 divide-y overflow-y-auto rounded-lg border text-sm">
            {base.materials.map((m) => (
              <li key={m.id}>
                <label className="flex items-center gap-2.5 px-3 py-2">
                  <input
                    type="checkbox"
                    className="size-4 shrink-0 accent-primary"
                    checked={inUse.has(m.id) || !p.hidden.includes(m.id)}
                    disabled={inUse.has(m.id)}
                    onChange={() => toggle(m.id)}
                  />
                  <span className="min-w-0 flex-1">{name(m)}</span>
                  {inUse.has(m.id) && <span className="text-xs text-muted-foreground">{t('preset.dialog.inUse')}</span>}
                </label>
              </li>
            ))}
            {p.added.map((m) => (
              <li key={m.id} className="flex items-center gap-2.5 py-1 pr-1 pl-3">
                <span className="min-w-0 flex-1">{name(m)}</span>
                <span className="text-xs text-muted-foreground">{t(inUse.has(m.id) ? 'preset.dialog.inUse' : 'basis.custom')}</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  disabled={inUse.has(m.id)}
                  onClick={() => removeAdded(m.id)}
                  aria-label={t('preset.dialog.removeSize', { name: name(m) })}
                >
                  <Trash2 />
                </Button>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setAdding(true)}>
              <Plus /> {t('preset.dialog.addSize')}
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => setP(resetPreset(p))}>
              <RotateCcw /> {t('preset.dialog.reset', { name: base.name[lang] })}
            </Button>
          </div>
        </fieldset>
      </FormDialog>
      {adding && (
        <MaterialDialog
          onClose={() => setAdding(false)}
          onAdd={(m) => {
            if (!findMaterial(m.id, p.added)) set({ added: [...p.added, m] });
            setAdding(false);
          }}
        />
      )}
    </>
  );
}

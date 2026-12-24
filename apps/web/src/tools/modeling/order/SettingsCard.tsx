import { useTranslation } from 'react-i18next';
import type { TakeoffSettings } from '@buildkit/framing';
import { Field, FieldRow } from '@/components/field';
import { FoldCard } from '@/components/fold';
import { NumberInput } from '@/components/number-input';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { LengthInput } from '../LengthInput';
import { usePreset } from '../model/derived';
import { doing, useProject } from '@/project/store';

/** What the take-off assumes. */
export function SettingsCard() {
  const { t } = useTranslation('framing');
  const s = useProject((x) => x.model.settings);
  const set = (patch: Partial<TakeoffSettings>) => void doing.typed('settings', patch);
  const { currency, units } = usePreset();
  const named = (label: string) => (units === 'mm' ? `${label}, ${t('mm')}` : label);
  return (
    <FoldCard title={t('settings.title')}>
      <FieldRow cols={2}>
        <Field label={named(t('settings.kerf'))} htmlFor="s-kerf">
          <LengthInput id="s-kerf" value={s.kerf} min={0} max={50} digits={1} onValue={(v) => v != null && set({ kerf: v })} />
        </Field>
        <Field label={named(t('settings.trim'))} htmlFor="s-trim">
          <LengthInput
            id="s-trim"
            value={s.trim ?? null}
            min={0}
            max={200}
            digits={1}
            allowEmpty
            placeholder={t('settings.trimSpare')}
            onValue={(v) => set({ trim: v ?? 0 })}
          />
        </Field>
      </FieldRow>
      <FieldRow cols={2}>
        <Field label={`${t('settings.sheetWaste')}, %`} htmlFor="s-waste">
          <NumberInput
            id="s-waste"
            value={s.sheetWaste}
            min={0}
            max={100}
            digits={1}
            onValue={(v) => v != null && set({ sheetWaste: v })}
          />
        </Field>
        <Field label={named(t('settings.maxStock'))} htmlFor="s-max">
          <LengthInput
            id="s-max"
            value={s.maxStock}
            min={500}
            max={30_000}
            digits={0}
            allowEmpty
            placeholder={t('settings.noLimit')}
            onValue={(v) => set({ maxStock: v })}
          />
        </Field>
      </FieldRow>
      <FieldRow cols={2}>
        <Field label={t('settings.currency')} htmlFor="s-currency">
          <Input
            id="s-currency"
            value={s.currency}
            placeholder={currency}
            maxLength={8}
            onChange={(e) => set({ currency: e.target.value })}
          />
        </Field>
      </FieldRow>
      <label className="flex items-center gap-2 text-sm">
        <Switch checked={s.fasteners} onCheckedChange={(v) => set({ fasteners: v })} /> {t('settings.fasteners')}
      </label>
      <p className="text-xs leading-relaxed text-muted-foreground">{t('settings.how')}</p>
    </FoldCard>
  );
}

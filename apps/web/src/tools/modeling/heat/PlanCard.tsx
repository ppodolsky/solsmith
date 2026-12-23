import { useTranslation } from 'react-i18next';
import { AIR_WAYS, type AirWay, type HeatPlan, type HeatReport } from '@buildkit/framing';
import { Field, FieldRow } from '@/components/field';
import { Fold } from '@/components/fold';
import { NativeSelect } from '@/components/native-select';
import { NumberInput } from '@/components/number-input';
import { Switch } from '@/components/ui/switch';
import { doing } from '@/project/store';
import { usePreset } from '../model/derived';
import { Section } from '../ui';
import { useHeatUnits } from './report';

const FLOWS = [35, 45, 55] as const;
const set = (patch: { readonly [K in keyof HeatPlan]?: HeatPlan[K] | null }) => void doing.typed('warmth', patch);

/** Who lives in it, how the air is changed, and what else the heating depends on. */
export function PlanCard({ r }: { r: HeatReport }) {
  const { t } = useTranslation('heat');
  const { plan } = r;
  const units = useHeatUnits(r.code);
  const feet = usePreset().units === 'ftin';
  const toShown = (c: number) => (feet ? c * 1.8 + 32 : c);
  const fromShown = (v: number) => (feet ? (v - 32) / 1.8 : v);
  const count = (k: 'people' | 'bedrooms' | 'baths' | 'toilets', min: number) => (
    <Field label={t(`plan.${k}`)} htmlFor={`w-${k}`}>
      <NumberInput id={`w-${k}`} value={plan[k]} min={min} max={20} digits={0} onValue={(v) => v != null && set({ [k]: Math.round(v) })} />
    </Field>
  );
  const flow = FLOWS.find((f) => f === plan.flow);
  return (
    <Section title={t('plan.title')}>
      <FieldRow cols={2}>
        {count('people', 1)}
        {count('bedrooms', 0)}
      </FieldRow>
      <FieldRow cols={2}>
        {count('baths', 0)}
        {count('toilets', 0)}
      </FieldRow>
      <Field label={t('plan.air')} htmlFor="w-air">
        <NativeSelect
          id="w-air"
          className="[&>select]:font-sans"
          value={plan.air}
          onChange={(e) => doing.now('warmth', { air: e.target.value as AirWay })}
        >
          {AIR_WAYS.map((a) => (
            <option key={a} value={a}>
              {t(`plan.ways.${a}`)}
            </option>
          ))}
        </NativeSelect>
      </Field>
      {plan.air === 'recuperator' && (
        <>
          <Field label={t('plan.back')} htmlFor="w-back">
            <NumberInput
              id="w-back"
              value={plan.back * 100}
              min={30}
              max={95}
              digits={0}
              onValue={(v) => v != null && set({ back: v / 100 })}
            />
          </Field>
          <label className="flex items-center gap-2 text-sm">
            <Switch checked={plan.moist} onCheckedChange={(moist) => doing.now('warmth', { moist })} /> {t('plan.moist')}
          </label>
        </>
      )}
      <Fold
        title={t('plan.more')}
        note={`${units.temp(r.inside)} · ${flow ? t(`plan.flows.${flow}`) : t('plan.otherFlow', { value: String(plan.flow) })}`}
      >
        <Field label={`${t('plan.inside')}, ${feet ? '°F' : '°C'}`} htmlFor="w-inside">
          <NumberInput
            id="w-inside"
            value={plan.inside == null ? null : toShown(plan.inside)}
            min={toShown(5)}
            max={toShown(30)}
            digits={1}
            allowEmpty
            placeholder={String(Math.round(toShown(r.inside)))}
            onValue={(v) => set({ inside: v == null ? null : fromShown(v) })}
          />
        </Field>
        <Field label={t('plan.flow')} htmlFor="w-flow">
          <NativeSelect
            id="w-flow"
            className="[&>select]:font-sans"
            value={plan.flow}
            onChange={(e) => doing.now('warmth', { flow: Number(e.target.value) })}
          >
            {!flow && <option value={plan.flow}>{t('plan.otherFlow', { value: String(plan.flow) })}</option>}
            {FLOWS.map((f) => (
              <option key={f} value={f}>
                {t(`plan.flows.${f}`)}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label={t('plan.leak')} htmlFor="w-leak">
          <NumberInput id="w-leak" value={plan.leak} min={0.1} max={20} digits={1} onValue={(v) => v != null && set({ leak: v })} />
        </Field>
        <Field label={t('plan.north')} htmlFor="w-north">
          <NumberInput id="w-north" value={plan.north} min={-360} max={360} digits={0} onValue={(v) => v != null && set({ north: v })} />
        </Field>
      </Fold>
    </Section>
  );
}

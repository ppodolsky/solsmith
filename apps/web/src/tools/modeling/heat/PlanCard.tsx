import { useTranslation } from 'react-i18next';
import type { HeatPlan, HeatReport } from '@buildkit/framing';
import { Field } from '@/components/field';
import { NativeSelect } from '@/components/native-select';
import { NumberInput } from '@/components/number-input';
import { doing } from '@/project/store';
import { QuantityInput } from '../QuantityInput';
import { Section } from '../ui';
import { useHeatUnits } from './report';

const FLOWS = [35, 45, 55] as const;
const set = (patch: { readonly [K in keyof HeatPlan]?: HeatPlan[K] | null }) => void doing.typed('warmth', patch);

/** How warm the rooms are, what heats them, and how the house stands to the sun. People and air are in the Air tab. */
export function PlanCard({ r }: { r: HeatReport }) {
  const { t } = useTranslation('heat');
  const { plan } = r;
  const units = useHeatUnits(r.code);
  const flow = FLOWS.find((f) => f === plan.flow);
  /** "warm floor, 35 °C". */
  const flowName = (c: number) => {
    const known = FLOWS.find((f) => f === c);
    return `${known ? t(`plan.flows.${known}`) : t('plan.otherFlow')}, ${units.temp(c)}`;
  };
  return (
    <Section title={t('plan.title')}>
      <Field label={`${t('plan.inside')}, ${units.field('temp').unit}`} htmlFor="w-inside">
        <QuantityInput
          id="w-inside"
          quantity="temp"
          value={plan.inside ?? null}
          min={5}
          max={30}
          usual={r.inside}
          allowEmpty
          onValue={(v) => set({ inside: v })}
        />
      </Field>
      <Field label={t('plan.flow')} htmlFor="w-flow">
        <NativeSelect
          id="w-flow"
          className="[&>select]:font-sans"
          value={plan.flow}
          onChange={(e) => doing.now('warmth', { flow: Number(e.target.value) })}
        >
          {!flow && <option value={plan.flow}>{flowName(plan.flow)}</option>}
          {FLOWS.map((f) => (
            <option key={f} value={f}>
              {flowName(f)}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field label={t('plan.north')} htmlFor="w-north">
        <NumberInput id="w-north" value={plan.north} min={-360} max={360} digits={0} onValue={(v) => v != null && set({ north: v })} />
      </Field>
    </Section>
  );
}

import { useTranslation } from 'react-i18next';
import { AIR_WAYS, type AirReport, type AirWay, type HeatPlan, type HeatReport } from '@buildkit/framing';
import { RECUPERATORS, usualRecuperator, type RecuperatorKind } from '@buildkit/norms';
import { Field, FieldRow } from '@/components/field';
import { Fold } from '@/components/fold';
import { NativeSelect } from '@/components/native-select';
import { NumberInput } from '@/components/number-input';
import { fmt } from '@/lib/format';
import { doing } from '@/project/store';
import { Asked } from '../heat/LossesCard';
import { useHeatUnits } from '../heat/report';
import { QuantityInput } from '../QuantityInput';
import { Section } from '../ui';

const set = (patch: { readonly [K in keyof HeatPlan]?: HeatPlan[K] | null }) => void doing.typed('warmth', patch);

/** Who lives in the house, and how its air is changed. */
export function PeopleCard({ r, heat }: { r: AirReport; heat: HeatReport | null }) {
  const { t } = useTranslation('air');
  const { plan } = r;
  const way: AirWay = r.drawn === 'none' ? plan.air : r.drawn;
  const count = (k: 'people' | 'bedrooms' | 'baths' | 'toilets', min: number) => (
    <Field label={t(`people.${k}`)} htmlFor={`w-${k}`}>
      <NumberInput id={`w-${k}`} value={plan[k]} min={min} max={20} digits={0} onValue={(v) => v != null && set({ [k]: Math.round(v) })} />
    </Field>
  );
  // ducts that are there are laid for the other way
  const choose = (air: AirWay) =>
    r.group && r.drawn !== 'none' ? doing.now('remake', r.group, { kind: air }) : doing.now('warmth', { air });
  const recovery = heat?.air.recovery;
  return (
    <Section title={t('people.title')}>
      <FieldRow cols={2}>
        {count('people', 1)}
        {count('bedrooms', 0)}
      </FieldRow>
      <FieldRow cols={2}>
        {count('baths', 0)}
        {count('toilets', 0)}
      </FieldRow>
      <Field label={t('people.air')} htmlFor="w-air">
        <NativeSelect id="w-air" className="[&>select]:font-sans" value={way} onChange={(e) => choose(e.target.value as AirWay)}>
          {AIR_WAYS.map((a) => (
            <option key={a} value={a}>
              {t(`people.ways.${a}`)}
            </option>
          ))}
        </NativeSelect>
      </Field>
      {way === 'recuperator' && (
        <Field label={t('people.kind')} htmlFor="w-kind">
          <NativeSelect
            id="w-kind"
            className="[&>select]:font-sans"
            value={plan.recuperator}
            onChange={(e) => doing.now('warmth', { recuperator: e.target.value as RecuperatorKind })}
          >
            {RECUPERATORS.map((k) => (
              <option key={k} value={k}>
                {t(`people.kinds.${k}`)}
              </option>
            ))}
          </NativeSelect>
        </Field>
      )}
      {recovery && !recovery.ok && (
        <p className="text-sm font-medium text-err">
          {t(heat.air.back ? 'back.weak' : 'back.due', { value: fmt(recovery.least * 100, 0) })}{' '}
          <span className="font-normal text-muted-foreground">
            <Asked by={recovery.ref} />
          </span>
        </p>
      )}
      <More r={r} way={way} />
    </Section>
  );
}

function More({ r: { plan, code }, way }: { r: AirReport; way: AirWay }) {
  const { t } = useTranslation('air');
  const units = useHeatUnits(code);
  const usual = usualRecuperator(plan.recuperator);
  return (
    <Fold title={t('people.more')}>
      {way === 'recuperator' && (
        <FieldRow cols={2}>
          <Field label={t('people.back')} htmlFor="w-back">
            <NumberInput
              id="w-back"
              value={plan.back == null ? null : plan.back * 100}
              min={20}
              max={98}
              digits={0}
              allowEmpty
              placeholder={String(Math.round(usual.back * 100))}
              onValue={(v) => set({ back: v == null ? null : v / 100 })}
            />
          </Field>
          <Field label={`${t('people.power')}, ${units.field('fan').unit}`} htmlFor="w-power">
            <QuantityInput
              quantity="fan"
              id="w-power"
              value={plan.power ?? null}
              min={0.05}
              max={2}
              usual={usual.power}
              allowEmpty
              onValue={(v) => set({ power: v })}
            />
          </Field>
        </FieldRow>
      )}
      <Field label={t('people.leak')} htmlFor="w-leak">
        <NumberInput id="w-leak" value={plan.leak} min={0.1} max={20} digits={1} onValue={(v) => v != null && set({ leak: v })} />
      </Field>
    </Fold>
  );
}

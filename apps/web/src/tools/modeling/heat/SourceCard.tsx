import { useTranslation } from 'react-i18next';
import { HEAT_SOURCES, loopOf, type EnergyReport, type Warmer } from '@buildkit/framing';
import { Field } from '@/components/field';
import { NativeSelect } from '@/components/native-select';
import { NumberInput } from '@/components/number-input';
import { typedText } from '@/lib/format';
import { doing, useProject } from '@/project/store';
import { useCurrency, useUnits } from '../model/derived';
import { Section } from '../ui';

/** What warms the house, and what a kWh of it costs. */
export function SourceCard({ energy }: { energy: EnergyReport }) {
  const { t } = useTranslation('heat');
  const currency = useCurrency();
  const { unit } = useUnits().field('energy');
  const hasLoop = !!loopOf(useProject((s) => s.model));
  const all: readonly Warmer[] = [...(hasLoop ? (['ground'] as const) : []), ...HEAT_SOURCES];
  return (
    <Section title={t('source.title')}>
      <Field label={t('source.by')} htmlFor="w-source">
        <NativeSelect
          id="w-source"
          className="[&>select]:font-sans"
          value={energy.warmer}
          // the pipes in the ground are used when nothing else is said
          onChange={(e) =>
            doing.now('energy', { source: e.target.value === 'ground' ? null : (e.target.value as (typeof HEAT_SOURCES)[number]) })
          }
        >
          {all.map((s) => (
            <option key={s} value={s}>
              {t(`source.kinds.${s}`)}
            </option>
          ))}
        </NativeSelect>
      </Field>
      {energy.bills.map(({ fuel, price }) => (
        <Field key={fuel} label={`${t(`source.fuel.${fuel}`)}, ${currency}/${unit}`} htmlFor={`w-price-${fuel}`}>
          <Price fuel={fuel} price={price} />
        </Field>
      ))}
    </Section>
  );
}

function Price({ fuel, price }: Pick<EnergyReport['bills'][number], 'fuel' | 'price'>) {
  const { t } = useTranslation('heat');
  const usual = price?.usual;
  return (
    <>
      <NumberInput
        id={`w-price-${fuel}`}
        value={price && !usual ? price.value : null}
        min={0}
        max={1000}
        digits={3}
        allowEmpty
        placeholder={usual ? typedText(Number(usual.value.toPrecision(3)), 4) : ''}
        onValue={(v) => doing.typed('energy', { prices: { [fuel]: v } })}
      />
      {usual ? (
        <a className="text-xs text-muted-foreground underline" href={usual.url} target="_blank" rel="noreferrer">
          {usual.clause}, {usual.seen}
        </a>
      ) : (
        !price && <p className="text-xs text-muted-foreground">{t('source.noPrice')}</p>
      )}
    </>
  );
}

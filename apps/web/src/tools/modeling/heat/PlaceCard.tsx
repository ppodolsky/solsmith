import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { codeOf, type HeatReport } from '@buildkit/framing';
import { CODE_IDS, emptySite, frostPlaces, RU_TOWNS, yearOf, type CodeId } from '@buildkit/norms';
import { Field } from '@/components/field';
import { NativeSelect } from '@/components/native-select';
import { fmt } from '@/lib/format';
import { useProject } from '@/project/store';
import { setSite, useSite } from '../loads/site';
import { Section } from '../ui';
import { useHeatUnits } from './report';

/** The place, whose winters everything here goes by. The same as in Loads, where the snow is. */
export function PlaceCard({ r }: { r: HeatReport | null }) {
  const { t } = useTranslation('heat');
  const { t: tl } = useTranslation('loads');
  const model = useProject((s) => s.model);
  const site = useSite();
  const code: CodeId = site?.code ?? codeOf(model);
  const units = useHeatUnits(code);
  const regions = useMemo(() => {
    const by = new Map<string, { id: string; name: string }[]>();
    for (const p of frostPlaces(code)) by.set(p.region, [...(by.get(p.region) ?? []), p]);
    return [...by];
  }, [code]);
  const choose = (place: string) => {
    const snow = code === 'ru' ? RU_TOWNS.find(([name]) => name === place)?.[1] : undefined;
    setSite({ code, ...emptySite(code), ...site, place: place || undefined, frost: undefined, ...(snow !== undefined && { snow }) });
  };
  /** "*" is the whole country, "* (south coast)" a part of it. */
  const nameOf = (name: string, region: string) =>
    name === '*' ? t('place.whole', { name: region }) : name.replace(/^\* \((.*)\)$/, '$1');
  const options = (places: readonly { id: string; name: string }[], region: string) =>
    places.map((p) => (
      <option key={p.id} value={p.id}>
        {nameOf(p.name, region)}
      </option>
    ));
  return (
    <Section title={t('place.title')}>
      <Field label={t('place.code')} htmlFor="w-code">
        <NativeSelect
          id="w-code"
          className="[&>select]:font-sans"
          value={code}
          onChange={(e) => {
            const next = CODE_IDS.find((c) => c === e.target.value);
            if (next && next !== code) setSite({ code: next, ...emptySite(next), ...(site?.soil && { soil: site.soil }) });
          }}
        >
          {CODE_IDS.map((c) => (
            <option key={c} value={c}>
              {tl(`site.codes.${c}`)}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field label={t('place.place')} htmlFor="w-place">
        <NativeSelect id="w-place" className="[&>select]:font-sans" value={site?.place ?? ''} onChange={(e) => choose(e.target.value)}>
          <option value="">{t('place.choose')}</option>
          {regions.map(([region, places]) =>
            region ? (
              <optgroup key={region} label={region}>
                {options(places, region)}
              </optgroup>
            ) : (
              options(places, region)
            ),
          )}
        </NativeSelect>
      </Field>
      {r && (
        <p className="text-xs leading-relaxed text-muted-foreground">
          {t('place.cold', { design: units.temp(r.weather.design), mean: units.temp(yearOf(r.weather).mean) })}
          {r.weather.station &&
            r.weather.station.km > 0 &&
            ` ${t('place.station', { name: r.weather.station.name, value: fmt(r.weather.station.km, 0) })}`}
        </p>
      )}
    </Section>
  );
}

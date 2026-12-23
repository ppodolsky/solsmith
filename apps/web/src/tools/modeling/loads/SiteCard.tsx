import { ExternalLink } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { FULL_CONTAINER, type LoadSite } from '@buildkit/framing';
import { CODE_IDS, CODES, DOCS, emptySite, gradeOf, RU_TOWNS, SOILS, TIMBER, type CodeId, type DocId } from '@buildkit/norms';
import { Fold } from '@/components/fold';
import { Field, FieldRow } from '@/components/field';
import { NativeSelect } from '@/components/native-select';
import { NumberInput } from '@/components/number-input';
import { fmt } from '@/lib/format';
import { Section } from '../ui';
import { usePreset } from '../model/derived';
import { frostOf, setSite, useMatters, usePresetBase, useSite } from './site';

/** Where the numbers of the site are looked up. */
const SOURCE: Readonly<Record<CodeId, DocId>> = { ru: 'sp20', eu: 'en1991-1-3', us: 'asce7-22', ca: 'nbc2020' };

const kept = (site: LoadSite | null): Partial<LoadSite> => {
  const { soil, frost, cargo, margin } = site ?? {};
  return { ...(soil && { soil }), ...(frost != null && { frost }), ...(cargo != null && { cargo }), ...(margin && { margin }) };
};
const MARGINS = [0, 0.1, 0.25, 0.5, 1];

/** The code, and what its maps say about the place. */
export function SiteCard() {
  const { t } = useTranslation('loads');
  const site = useSite();
  const base = usePresetBase();
  return (
    <Section title={t('site.title')}>
      <Field label={t('site.code')} htmlFor="l-code">
        <NativeSelect
          id="l-code"
          className="[&>select]:font-sans"
          value={site?.code ?? ''}
          onChange={(e) => {
            const code = CODE_IDS.find((c) => c === e.target.value);
            // units and maps differ, so only what lies in the ground carries over
            if (code && code !== site?.code) setSite({ code, ...emptySite(code), ...kept(site) });
          }}
        >
          {!site && <option value="">{t('site.choose')}</option>}
          {CODE_IDS.map((c) => (
            <option key={c} value={c}>
              {t(`site.codes.${c}`)}
            </option>
          ))}
        </NativeSelect>
      </Field>
      {base === 'au' && <p className="text-xs text-muted-foreground">{t('site.noCode')}</p>}
      {base === 'uk' && site?.code === 'eu' && <p className="text-xs text-muted-foreground">{t('site.uk')}</p>}
      {site && <Place key={site.code} site={site} />}
    </Section>
  );
}

function Place({ site }: { site: LoadSite }) {
  const { t } = useTranslation('loads');
  const matters = useMatters();
  const feet = usePreset().units === 'ftin';
  const [metre, tonne] = feet ? [0.3048, 0.45359237] : [1, 1]; // feet, thousands of pounds
  const frost = frostOf(site);
  const shown = (v: number, per: number) => fmt(v / per, 1);
  const asksFrost = matters.soil && !!site.soil && site.soil !== 'gravel' && site.soil !== 'bad';
  const frostField = asksFrost && (
    <Field
      label={
        <>
          {t('site.frost')} <span className="font-normal text-muted-foreground">{feet ? 'ft' : t('unit.m')}</span>
        </>
      }
      htmlFor="l-frost"
    >
      <NumberInput
        id="l-frost"
        value={site.frost == null ? null : site.frost / metre}
        min={0}
        max={5 / metre}
        digits={2}
        allowEmpty
        placeholder={frost == null ? '—' : shown(frost, metre)}
        onValue={(v) => set({ frost: v == null ? undefined : v * metre })}
      />
      {frost == null && <p className="text-xs leading-relaxed text-muted-foreground">{t('site.frostHint')}</p>}
    </Field>
  );
  const spec = CODES[site.code].site;
  const unit = (u: 'kPa' | 'psf' | 'm/s' | 'mph') => (u === 'kPa' ? t('unit.kPa') : u);
  const set = (patch: Partial<LoadSite>) => setSite({ ...site, ...patch });
  const terrains = t(`site.terrains.${site.code}`, { returnObjects: true }) as Record<string, string>;
  const named = (load: 'snow' | 'wind') => (
    <span>
      {t(`site.${load}.${site.code}`)} <span className="font-normal text-muted-foreground">{unit(spec[load].unit)}</span>
    </span>
  );
  const choice = (load: 'snow' | 'wind') => {
    const { districts, max } = spec[load];
    if (!districts)
      return (
        <NumberInput
          id={`l-${load}`}
          value={site[load]}
          min={0}
          max={max}
          digits={2}
          allowEmpty
          placeholder="—"
          onValue={(v) => set({ [load]: v })}
        />
      );
    const options = districts.map((d) => (
      <option key={d.name} value={d.name}>
        {t('site.district', { name: d.name, value: fmt(d.value, 2) })}
      </option>
    ));
    const chosen = districts.find((d) => d.value === site[load])?.name ?? '';
    if (load === 'wind')
      return (
        <NativeSelect
          id="l-wind"
          className="[&>select]:font-sans"
          value={chosen}
          onChange={(e) => set({ wind: districts.find((d) => d.name === e.target.value)?.value ?? null })}
        >
          <option value="">{t('site.choose')}</option>
          {options}
        </NativeSelect>
      );
    return (
      <NativeSelect
        id="l-snow"
        className="[&>select]:font-sans"
        value={site.place ?? chosen}
        onChange={(e) => {
          const town = RU_TOWNS.find(([name]) => name === e.target.value);
          const snow = town?.[1] ?? districts.find((d) => d.name === e.target.value)?.value ?? null;
          set({ snow, place: town?.[0] });
        }}
      >
        <option value="">{t('site.choose')}</option>
        <optgroup label={t('site.byDistrict')}>{options}</optgroup>
        <optgroup label={t('site.byTown')}>
          {RU_TOWNS.map(([name, value]) => (
            <option key={name} value={name}>
              {name}: {fmt(value, 2)}
            </option>
          ))}
        </optgroup>
      </NativeSelect>
    );
  };
  const source = DOCS[SOURCE[site.code]];
  const { grades } = TIMBER[site.code];
  const grade = gradeOf(site.code, site.timber);
  const gradeName = (id: string) => {
    const name = grades.find((g) => g.id === id)?.name ?? id;
    return site.code === 'ru' ? t('site.grade', { name }) : name;
  };
  const known = site.snow != null && site.wind != null;
  const help = (
    <p className="text-xs leading-relaxed text-muted-foreground">
      {t(`site.help.${site.code}`)}{' '}
      <a
        href={source.url}
        target="_blank"
        rel="noreferrer"
        className="inline-flex items-center gap-1 font-medium text-foreground underline underline-offset-2"
      >
        {t('site.where')} <ExternalLink className="size-3" />
      </a>
    </p>
  );
  return (
    <>
      <FieldRow cols={2}>
        <Field label={named('snow')} htmlFor="l-snow">
          {choice('snow')}
        </Field>
        <Field label={named('wind')} htmlFor="l-wind">
          {choice('wind')}
        </Field>
      </FieldRow>
      {spec.rain && (
        <Field
          label={
            <>
              {t('site.rain')} <span className="font-normal text-muted-foreground">{unit(spec.rain.unit)}</span>
            </>
          }
          htmlFor="l-rain"
        >
          <NumberInput
            id="l-rain"
            value={site.rain}
            min={0}
            max={spec.rain.max}
            digits={2}
            allowEmpty
            placeholder="—"
            onValue={(rain) => set({ rain })}
          />
        </Field>
      )}
      {matters.soil && (
        <Field label={t('site.soil')} htmlFor="l-soil">
          <NativeSelect
            id="l-soil"
            className="[&>select]:font-sans"
            value={site.soil ?? ''}
            onChange={(e) => set({ soil: SOILS.find((s) => s === e.target.value) })}
          >
            <option value="">{t('site.choose')}</option>
            {SOILS.map((s) => (
              <option key={s} value={s}>
                {t(`site.soils.${s}`)}
              </option>
            ))}
          </NativeSelect>
          <p className="text-xs leading-relaxed text-muted-foreground">{t('site.soilHint')}</p>
        </Field>
      )}
      {frost == null && frostField}
      <Field label={t('site.margin')} htmlFor="l-margin">
        <NativeSelect
          id="l-margin"
          className="[&>select]:font-sans"
          value={site.margin ?? 0}
          onChange={(e) => set({ margin: Number(e.target.value) || undefined })}
        >
          {MARGINS.map((m) => (
            <option key={m} value={m}>
              {m ? t('site.marginOf', { value: fmt(m * 100, 0) }) : t('site.marginNone')}
            </option>
          ))}
        </NativeSelect>
      </Field>
      {!known && help}
      <Fold title={t('site.more')} note={`${terrains[site.terrain]} · ${gradeName(grade)}`}>
        <Field label={t('site.terrain')} htmlFor="l-terrain">
          <NativeSelect
            id="l-terrain"
            className="[&>select]:font-sans"
            value={site.terrain}
            onChange={(e) => set({ terrain: e.target.value })}
          >
            {spec.terrains.map((x) => (
              <option key={x} value={x}>
                {terrains[x]}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label={t('site.timber')} htmlFor="l-timber">
          <NativeSelect id="l-timber" className="[&>select]:font-sans" value={grade} onChange={(e) => set({ timber: e.target.value })}>
            {grades.map((g) => (
              <option key={g.id} value={g.id}>
                {gradeName(g.id)}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <p className="text-xs leading-relaxed text-muted-foreground">{t('site.timberHint')}</p>
        {frost != null && frostField}
        {matters.box && (
          <Field
            label={
              <>
                {t('site.cargo')} <span className="font-normal text-muted-foreground">{feet ? '1000 lb' : t('unit.t')}</span>
              </>
            }
            htmlFor="l-cargo"
          >
            <NumberInput
              id="l-cargo"
              value={site.cargo == null ? null : site.cargo / tonne}
              min={0}
              max={40 / tonne}
              digits={1}
              allowEmpty
              placeholder={shown(FULL_CONTAINER, tonne)}
              onValue={(v) => set({ cargo: v == null ? undefined : v * tonne })}
            />
          </Field>
        )}
        {known && help}
      </Fold>
    </>
  );
}

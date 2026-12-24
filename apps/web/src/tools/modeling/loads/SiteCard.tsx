import { GROUND_WATER, SOILS } from '@buildkit/physics';
import { ExternalLink } from 'lucide-react';
import { Fragment, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SAFETY, safetyOf, strongerOnes, type FramingModel, type LoadSite } from '@buildkit/framing';
import {
  CODE_IDS,
  CODES,
  DOCS,
  emptySite,
  gradeOf,
  ISO1496,
  frostPlaces,
  frostSource,
  RU_TOWNS,
  TIMBER,
  type CodeId,
  type DocId,
  type Frost,
  type FrostPlace,
} from '@buildkit/norms';
import { Fold } from '@/components/fold';
import { Field, FieldRow } from '@/components/field';
import { NativeSelect } from '@/components/native-select';
import { Section } from '../ui';
import { fmt } from '@/lib/format';
import { useProject } from '@/project/store';
import { useUnits } from '../model/derived';
import { OtherSurroundings } from '../model/surroundings';
import type { Quantity } from '../model/units';
import { QuantityInput } from '../QuantityInput';
import { SafetyField } from '../SafetyField';
import { frostOf, isKnown, mattersIn, useMatters, usePresetBase, useSetSite, useSite } from './site';

/** Where the numbers of the site are looked up. */
const SOURCE: Readonly<Record<CodeId, DocId>> = { ru: 'sp20', eu: 'en1991-1-3', us: 'asce7-22', ca: 'nbc2020' };

const kept = (site: LoadSite | null): Partial<LoadSite> => {
  const { soil, water, frost, cargo, margin } = site ?? {};
  return {
    ...(soil && { soil }),
    ...(water && { water }),
    ...(frost != null && { frost }),
    ...(cargo != null && { cargo }),
    ...(margin && { margin }),
  };
};

/** The code, and what its maps say about the place; with what is needed less often folded away. */
export function SiteCard() {
  const { t } = useTranslation('loads');
  return (
    <Section title={t('site.title')}>
      <SiteForm />
    </Section>
  );
}

/** The same without a frame of its own, for the settings: of the project, or of those to come. */
export function SiteForm() {
  const site = useSite();
  const setSite = useSetSite();
  const matters = useMatters();
  const note = useStronger();
  return (
    <>
      <SiteFields matters={matters} />
      {site && (
        <>
          <SafetyField
            id="l-safety"
            value={safetyOf(site)}
            note={note}
            onValue={(v) => setSite({ ...site, margin: v > SAFETY.least ? v - SAFETY.least : undefined })}
          />
          <More key={site.code} site={site} matters={matters} />
        </>
      )}
    </>
  );
}

/** What in the project was asked to be stronger than all of it, for the number of the project does nothing to that. */
function useStronger(): string | undefined {
  const { t } = useTranslation('framing');
  const isOther = !!useContext(OtherSurroundings);
  const model = useProject((s) => s.model);
  const own = isOther ? [] : strongerOnes(model).map(({ name, safety }) => `${name} ${fmt(safety, 2)}`);
  return own.length ? t('safety.own', { list: own.join(', ') }) : undefined;
}

/** Where it will stand, as a line in the window of something: what is known of it, or a way to say it there. */
export function SiteLine({ model }: { model: FramingModel }) {
  const { t } = useTranslation('loads');
  const { t: tf } = useTranslation('framing');
  const u = useUnits();
  const site = useSite();
  const matters = mattersIn(model);
  const [wasKnown] = useState(() => isKnown(site));
  const [isAsked, setAsked] = useState(false);
  const fields = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (isAsked) fields.current?.querySelector('select')?.focus();
  }, [isAsked]);
  if (!wasKnown && !isAsked)
    return (
      <p className="text-sm text-muted-foreground">
        {tf('worked.usual')}{' '}
        <button type="button" className="text-left font-medium text-foreground underline underline-offset-2" onClick={() => setAsked(true)}>
          {tf('worked.site')}
        </button>
      </p>
    );
  const of = (load: 'snow' | 'wind') => {
    const value = site?.[load];
    return value == null ? [] : [t(`site.said.${load}`, { value: u[measured(site!.code, load)](value) })];
  };
  const said = [...of('snow'), ...of('wind'), ...(isKnown(site) && matters.soil && !site?.soil ? [t('site.said.noSoil')] : [])];
  return (
    <Fold title={t('site.title')} note={said.join(', ')} startsOpen={isAsked}>
      <div ref={fields} className="space-y-3">
        <SiteFields matters={matters} />
      </div>
    </Fold>
  );
}

type Matters = ReturnType<typeof mattersIn>;

const measured = (code: CodeId, load: 'snow' | 'wind') => (CODES[code].site[load].unit === 'm/s' ? 'speed' : 'pressure');
function useChange(site: LoadSite): (patch: Partial<LoadSite>) => void {
  const setSite = useSetSite();
  return (patch) => setSite({ ...site, ...patch });
}

/** All that has to be said about the place. */
function SiteFields({ matters }: { matters: Matters }) {
  const { t } = useTranslation('loads');
  const site = useSite();
  const setSite = useSetSite();
  const base = usePresetBase();
  return (
    <>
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
      {site && (
        <Fragment key={site.code}>
          <Weather site={site} />
          {matters.soil && <Ground site={site} />}
          {!isKnown(site) && <Help code={site.code} />}
        </Fragment>
      )}
    </>
  );
}

/** A label with the unit its field is typed in. */
function Named({ label, q }: { label: string; q: Quantity }) {
  const u = useUnits();
  return (
    <span>
      {label} <span className="font-normal text-muted-foreground">{u.field(q).unit}</span>
    </span>
  );
}

function Weather({ site }: { site: LoadSite }) {
  const change = useChange(site);
  const { t } = useTranslation('loads');
  const u = useUnits();
  const spec = CODES[site.code].site;
  const choice = (load: 'snow' | 'wind') => {
    const { districts, max } = spec[load];
    if (!districts)
      return (
        <QuantityInput
          id={`l-${load}`}
          quantity={measured(site.code, load)}
          value={site[load]}
          min={0}
          max={max}
          allowEmpty
          placeholder="—"
          onValue={(v) => change({ [load]: v })}
        />
      );
    const options = districts.map((d) => (
      <option key={d.name} value={d.name}>
        {t('site.district', { name: d.name, value: u[measured(site.code, load)](d.value) })}
      </option>
    ));
    const chosen = districts.find((d) => d.value === site[load])?.name ?? '';
    const town = RU_TOWNS.find(([name, snow]) => name === site.place && snow === site.snow)?.[0];
    if (load === 'wind')
      return (
        <NativeSelect
          id="l-wind"
          className="[&>select]:font-sans"
          value={chosen}
          onChange={(e) => change({ wind: districts.find((d) => d.name === e.target.value)?.value ?? null })}
        >
          <option value="">{t('site.choose')}</option>
          {options}
        </NativeSelect>
      );
    return (
      <NativeSelect
        id="l-snow"
        className="[&>select]:font-sans"
        value={town ?? chosen}
        onChange={(e) => {
          const picked = RU_TOWNS.find(([name]) => name === e.target.value);
          const snow = picked?.[1] ?? districts.find((d) => d.name === e.target.value)?.value ?? null;
          change({ snow, ...(picked && { place: picked[0] }) });
        }}
      >
        <option value="">{t('site.choose')}</option>
        <optgroup label={t('site.byDistrict')}>{options}</optgroup>
        <optgroup label={t('site.byTown')}>
          {RU_TOWNS.map(([name, value]) => (
            <option key={name} value={name}>
              {name}: {u.pressure(value)}
            </option>
          ))}
        </optgroup>
      </NativeSelect>
    );
  };
  return (
    <>
      <FieldRow cols={2}>
        <Field label={<Named label={t(`site.snow.${site.code}`)} q={measured(site.code, 'snow')} />} htmlFor="l-snow">
          {choice('snow')}
        </Field>
        <Field label={<Named label={t(`site.wind.${site.code}`)} q={measured(site.code, 'wind')} />} htmlFor="l-wind">
          {choice('wind')}
        </Field>
      </FieldRow>
      {spec.rain && (
        <Field label={<Named label={t('site.rain')} q="pressure" />} htmlFor="l-rain">
          <QuantityInput
            id="l-rain"
            quantity="pressure"
            value={site.rain}
            min={0}
            max={spec.rain.max}
            allowEmpty
            placeholder="—"
            onValue={(rain) => change({ rain })}
          />
        </Field>
      )}
    </>
  );
}

const asksFrost = (site: LoadSite) => !!site.soil && site.soil !== 'gravel' && site.soil !== 'bad';

/** What it stands in, and how deep that freezes. */
function Ground({ site }: { site: LoadSite }) {
  const change = useChange(site);
  const { t } = useTranslation('loads');
  const frost = frostOf(site);
  return (
    <>
      <Field label={t('site.soil')} htmlFor="l-soil">
        <NativeSelect
          id="l-soil"
          className="[&>select]:font-sans"
          value={site.soil ?? ''}
          onChange={(e) => change({ soil: SOILS.find((s) => s === e.target.value) })}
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
      {asksFrost(site) && (
        <>
          {site.soil !== 'soft' && (
            <Field label={t('site.water')} htmlFor="l-water">
              <NativeSelect
                id="l-water"
                className="[&>select]:font-sans"
                value={site.water ?? 'usual'}
                onChange={(e) => {
                  const water = GROUND_WATER.find((w) => w === e.target.value);
                  change({ water: water === 'usual' ? undefined : water });
                }}
              >
                {GROUND_WATER.map((w) => (
                  <option key={w} value={w}>
                    {t(`site.waters.${w}`)}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          )}
          {site.code !== 'ru' && <FrostPlaces site={site} />}
          {frost && site.frost == null && <FrostNote frost={frost} />}
          {frost == null && <FrostField site={site} />}
        </>
      )}
    </>
  );
}

function FrostField({ site }: { site: LoadSite }) {
  const change = useChange(site);
  const { t } = useTranslation('loads');
  const frost = frostOf(site);
  return (
    <Field label={<Named label={t('site.frost')} q="level" />} htmlFor="l-frost">
      <QuantityInput
        id="l-frost"
        quantity="level"
        value={site.frost ?? null}
        min={0}
        max={5}
        allowEmpty
        placeholder="—"
        usual={frost?.depth}
        onValue={(v) => change({ frost: v ?? undefined })}
      />
      {frost == null && <p className="text-xs leading-relaxed text-muted-foreground">{t('site.frostHint')}</p>}
    </Field>
  );
}

/** Where to look up what is asked. */
function Help({ code }: { code: CodeId }) {
  const { t } = useTranslation('loads');
  return (
    <p className="text-xs leading-relaxed text-muted-foreground">
      {t(`site.help.${code}`)}{' '}
      <a
        href={DOCS[SOURCE[code]].url}
        target="_blank"
        rel="noreferrer"
        className="inline-flex items-center gap-1 font-medium text-foreground underline underline-offset-2"
      >
        {t('site.where')} <ExternalLink className="size-3" />
      </a>
    </p>
  );
}

/** What has a usual answer. */
function More({ site, matters }: { site: LoadSite; matters: Matters }) {
  const change = useChange(site);
  const { t } = useTranslation('loads');
  const spec = CODES[site.code].site;
  const terrains = t(`site.terrains.${site.code}`, { returnObjects: true }) as Record<string, string>;
  const { grades } = TIMBER[site.code];
  const grade = gradeOf(site.code, site.timber);
  const gradeName = (id: string) => {
    const name = grades.find((g) => g.id === id)?.name ?? id;
    return site.code === 'ru' ? t('site.grade', { name }) : name;
  };
  return (
    <Fold title={t('site.more')} note={`${terrains[site.terrain]} · ${gradeName(grade)}`}>
      <Field label={t('site.terrain')} htmlFor="l-terrain">
        <NativeSelect
          id="l-terrain"
          className="[&>select]:font-sans"
          value={site.terrain}
          onChange={(e) => change({ terrain: e.target.value })}
        >
          {spec.terrains.map((x) => (
            <option key={x} value={x}>
              {terrains[x]}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field label={t('site.timber')} htmlFor="l-timber">
        <NativeSelect id="l-timber" className="[&>select]:font-sans" value={grade} onChange={(e) => change({ timber: e.target.value })}>
          {grades.map((g) => (
            <option key={g.id} value={g.id}>
              {gradeName(g.id)}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <p className="text-xs leading-relaxed text-muted-foreground">{t('site.timberHint')}</p>
      {matters.soil && asksFrost(site) && frostOf(site) != null && <FrostField site={site} />}
      {matters.box && (
        <Field label={<Named label={t('site.cargo')} q="cargo" />} htmlFor="l-cargo">
          <QuantityInput
            id="l-cargo"
            quantity="cargo"
            value={site.cargo ?? null}
            min={0}
            max={40}
            allowEmpty
            usual={ISO1496.rating.value}
            onValue={(v) => change({ cargo: v ?? undefined })}
          />
        </Field>
      )}
      {isKnown(site) && <Help code={site.code} />}
    </Fold>
  );
}

/** The nearest place whose frost is known, by region. */
function FrostPlaces({ site }: { site: LoadSite }) {
  const change = useChange(site);
  const { t } = useTranslation('loads');
  const regions = useMemo(() => {
    const by = new Map<string, FrostPlace[]>();
    for (const p of frostPlaces(site.code)) by.set(p.region, [...(by.get(p.region) ?? []), p]);
    return [...by];
  }, [site.code]);
  return (
    <Field label={t('site.nearest')} htmlFor="l-nearest">
      <NativeSelect
        id="l-nearest"
        className="[&>select]:font-sans"
        value={site.place ?? ''}
        onChange={(e) => change({ place: e.target.value || undefined, frost: undefined })}
      >
        <option value="">{t('site.choose')}</option>
        {regions.map(([region, places]) => (
          <optgroup key={region} label={region}>
            {places.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name === '*' ? t('site.wholeRegion', { name: region }) : p.name}
              </option>
            ))}
          </optgroup>
        ))}
      </NativeSelect>
    </Field>
  );
}

/** How deep it freezes at the place chosen, and who says so. */
function FrostNote({ frost }: { frost: Frost }) {
  const { t } = useTranslation('loads');
  const u = useUnits();
  const source = frostSource(frost.source);
  return (
    <p className="text-xs leading-relaxed text-muted-foreground">
      {t('site.freezes', { value: u.level(frost.depth) })}
      {frost.station && ` ${t('site.station', { name: frost.station, value: frost.km === undefined ? '?' : u.far(frost.km) })}`}{' '}
      <a
        href={source.url}
        target="_blank"
        rel="noreferrer"
        title={source.title}
        className="font-medium text-foreground underline underline-offset-2"
      >
        {t(`site.frostBy.${frost.by}`)}
      </a>
    </p>
  );
}

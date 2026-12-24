import { Check, Copy, FileSpreadsheet } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { orderCsv, PRICE_UNITS, type CostLine, type OrderLine, type PriceUnit } from '@buildkit/framing';
import { NativeSelect } from '@/components/native-select';
import { NumberInput } from '@/components/number-input';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { download, fileBase } from '@/lib/file';
import { decimalSeparator, fmt } from '@/lib/format';
import { ShopLink } from '@/tools/shop/ShopLink';
import { useCurrency, useMaterialLanguage, usePreset, usePriceUnit, useTakeoff, useUnits, type ProjectUnits } from '../model/derived';
import { useEditor } from '../model/editor';
import { doing, useProject } from '@/project/store';
import { NotStructural, Section } from '../ui';
import { WoodCard } from '../wood/WoodCard';
import { CuttingList } from './CuttingList';
import { useMoney } from '../design/said';
import { useOrder } from './lines';
import { pricedByLine, priceUnits, reprice, typedOf, unitOf } from './prices';
import { SettingsCard } from './SettingsCard';

/** What to buy, what to cut it into, and the list to send to a supplier. */
export default function OrderMode() {
  const { t } = useTranslation('framing');
  const take = useTakeoff();
  const { goods: lines, work, cost } = useOrder();
  const name = useProject((s) => s.name);
  const currency = useCurrency();
  const u = useUnits();
  const priceUnit = usePriceUnit();
  const grade = usePreset().grade[useMaterialLanguage()];
  const [pricing, setPricing] = useState(() => [...lines, ...work].some(typedOf));
  const money = useMoney();
  const [copied, setCopied] = useState<'yes' | 'no' | null>(null);

  if (!lines.length && !take.oversize.length)
    return (
      <div className="mx-auto max-w-xl space-y-3 p-6 text-center">
        <p className="text-sm text-muted-foreground">{t('order.empty')}</p>
        <Button asChild>
          <Link to="/modeling/design">{t('order.toModel')}</Link>
        </Button>
      </div>
    );

  const amount = (l: OrderLine) => {
    const parts = [
      l.mass ? u.mass(l.mass) : '',
      l.volume && l.unit !== 'm3' ? (!l.litres ? u.volume(l.volume) : l.count > 1 ? u.liquid(l.volume * 1000) : '') : '',
      l.area ? u.area(l.area) : '',
      l.rough ? t('order.rough') : '',
    ];
    return parts.filter(Boolean).join(', ');
  };
  const count = (l: OrderLine) => (l.unit === 'm3' ? u.bulk(l.count) : t(`qty.${l.unit}`, { count: l.count, n: fmt(l.count, 0) }));
  const long = (l: OrderLine) => sizeOf(l, u);
  const unpriced = cost.missing.length;

  const copy = async () => {
    const text = [
      name,
      take.timberBought > 0 ? `${t('order.grade')}: ${grade}` : '',
      ...lines.map((l) => `${[l.name, long(l)].filter(Boolean).join(', ')} — ${count(l)}${amount(l) ? ` (${amount(l)})` : ''}`),
      take.oversize.length ? t('order.oversize', { count: take.oversize.length }) : '',
      t('order.disclaimer'),
    ];
    try {
      await navigator.clipboard.writeText(text.filter(Boolean).join('\n'));
      setCopied('yes');
    } catch {
      setCopied('no');
    }
    setTimeout(() => setCopied(null), 2500);
  };

  const csv = () => {
    // a guess of ours is nothing to send to a shop
    const own = lines.map((l) => (l.usual ? { ...l, price: undefined, total: undefined } : l));
    const text = orderCsv(own, {
      headers: [
        t('order.col.name'),
        `${t('order.col.length')}, ${u.units === 'mm' ? t('mm') : t('order.feetInches')}`,
        t('order.col.count'),
        t('order.col.unit'),
        u.field('volume').unit,
        u.field('area').unit,
        u.field('mass').unit,
        t('order.col.price'),
        t('order.col.per'),
        currency ? `${t('order.total')}, ${currency}` : t('order.total'),
      ],
      units: { pcs: t('unit.pcs'), sheets: t('unit.sheets'), rolls: t('unit.rolls'), packs: t('unit.packs'), cans: t('unit.cans'), m3: u.field('bulk').unit }, // prettier-ignore
      per: Object.fromEntries(PRICE_UNITS.map((x) => [x, priceUnit(x)])) as Record<PriceUnit, string>,
      decimal: decimalSeparator(),
      roughMark: t('order.rough'),
      in: u.units,
    });
    download(new Blob([text], { type: 'text/csv;charset=utf-8' }), `${fileBase(name, 'order')}.csv`);
  };

  // lengths of one material follow each other
  const grouped = (all: readonly CostLine[]) =>
    all.reduce<CostLine[][]>((groups, l) => {
      const same = groups.at(-1);
      if (same?.[0]!.priceKey === l.priceKey) same.push(l);
      else groups.push([l]);
      return groups;
    }, []);

  return (
    <div className="touch-targets mx-auto max-w-4xl p-3 sm:p-5">
      <div className="min-w-0 space-y-4">
        <Section
          title={t('order.title')}
          action={
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={() => void copy()}>
                {copied === 'yes' ? <Check /> : <Copy />}{' '}
                {t(copied === 'yes' ? 'order.copied' : copied === 'no' ? 'order.copyFailed' : 'order.copy')}
              </Button>
              <Button variant="outline" size="sm" onClick={csv}>
                <FileSpreadsheet /> CSV
              </Button>
            </div>
          }
        >
          <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1 text-sm">
            {take.timberBought > 0 && (
              <span>
                {t('order.timber')} <span className="font-mono font-semibold">{u.volume(take.timberBought)}</span>{' '}
                {u.volume(take.timberNet) !== u.volume(take.timberBought) && (
                  <span className="text-xs text-muted-foreground">{t('order.timberNet', { value: u.volume(take.timberNet) })}</span>
                )}
              </span>
            )}
            {take.steelBought > 0 && (
              <span>
                {t('order.steel')} <span className="font-mono font-semibold">{u.mass(take.steelBought)}</span>{' '}
                {u.mass(take.steelNet) !== u.mass(take.steelBought) && (
                  <span className="text-xs text-muted-foreground">{t('order.timberNet', { value: u.mass(take.steelNet) })}</span>
                )}
              </span>
            )}
            {cost.total > 0 && (
              <span>
                {t(work.length ? 'order.totalWork' : 'order.total')} <span className="font-mono font-semibold">{money(cost)}</span>{' '}
                {unpriced > 0 && <span className="text-xs text-muted-foreground">{t('order.unpriced', { count: unpriced })}</span>}
              </span>
            )}
            <label className="ml-auto flex items-center gap-2">
              <Switch checked={pricing} onCheckedChange={setPricing} /> {t('order.prices')}
            </label>
          </div>
          {take.oversize.length > 0 && (
            <p role="alert" className="rounded-lg border border-err/50 bg-err/10 px-3 py-2 text-xs">
              {t('order.oversize', { count: take.oversize.length })}. {t('order.oversizeHint')}{' '}
              <Link to="/modeling/design" className="font-medium underline" onClick={() => useEditor.getState().select(take.oversize)}>
                {t('order.show')}
              </Link>
            </p>
          )}
          {take.unknown.length > 0 && (
            <p role="alert" className="text-xs text-err">
              {t('order.unknown', { count: take.unknown.length })}
            </p>
          )}
          <ul className="divide-y" aria-label={t('order.title')}>
            {grouped(lines).map((g) => (
              <Group key={g[0]!.priceKey} lines={g} u={u} count={count} amount={amount} pricing={pricing} />
            ))}
          </ul>
          {pricing && work.length > 0 && (
            <>
              <h3 className="border-t pt-3 text-sm font-semibold">{t('order.work.title')}</h3>
              <ul className="divide-y" aria-label={t('order.work.title')}>
                {grouped(work).map((g) => (
                  <Group key={g[0]!.priceKey} lines={g} u={u} count={count} amount={amount} pricing />
                ))}
              </ul>
            </>
          )}
          {cost.isAbout && <p className="text-xs text-muted-foreground">{t('order.usual')}</p>}
        </Section>
        <WoodCard />
        <CuttingList take={take} />
        <SettingsCard />
        <NotStructural />
      </div>
    </div>
  );
}

/** Of a stick or a can. */
const sizeOf = (l: OrderLine, u: ProjectUnits): string => (l.length ? u.long(l.length) : l.litres ? u.liquid(l.litres) : '');

function Group({
  lines,
  u,
  count,
  amount,
  pricing,
}: {
  lines: readonly CostLine[];
  u: ProjectUnits;
  count: (l: OrderLine) => string;
  amount: (l: OrderLine) => string;
  pricing: boolean;
}) {
  const { t } = useTranslation('framing');
  const first = lines[0]!;
  const currency = useCurrency();
  const priceUnit = usePriceUnit();
  const preset = usePreset();
  const units = priceUnits(first.kind, preset, unitOf(lines));
  const usual = first.usual && first.price && units.includes(first.price.per) ? first.price.per : undefined;
  const [chosen, setChosen] = useState<PriceUnit>(usual ?? units[0]!);
  const per = unitOf(lines) ?? chosen;
  const byLine = pricedByLine(lines, per);
  const money = useMoney();
  /** What is taken while nothing is typed, by the unit that is chosen. */
  const hintOf = (l: CostLine) => {
    const one = !l.usual
      ? undefined
      : l.price?.per === per
        ? l.price.value
        : per === 'pcs' && l.total != null
          ? l.total / l.count
          : undefined;
    return one === undefined ? t('order.price') : `≈ ${fmt(one, one < 100 ? 2 : 0)}`;
  };
  const price = (l: CostLine, key: string, name: string) => (
    <NumberInput
      className="w-24"
      value={typedOf(l)?.value ?? null}
      min={0}
      max={1e9}
      allowEmpty
      placeholder={hintOf(l)}
      aria-label={t('order.priceOf', { name })}
      onValue={(v) => doing.typed('price', { [key]: v == null ? null : { value: v, per } })}
    />
  );
  const shop = first.kind === 'part' && <ShopLink part={first.priceKey} sets={lines.reduce((s, l) => s + l.count, 0)} />;
  if (!pricing)
    return (
      <li className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-2.5 text-sm">
        <div className="min-w-0 font-medium">
          {first.name}
          {shop}
        </div>
        <ul className="ml-auto space-y-1 text-right">
          {lines.map((l) => (
            <li key={l.id}>
              <span className="text-xs text-muted-foreground">{amount(l)}</span>{' '}
              <span className="ml-1 font-mono">
                {sizeOf(l, u) && `${sizeOf(l, u)} × `}
                <strong className="font-semibold">{count(l)}</strong>
              </span>
            </li>
          ))}
        </ul>
      </li>
    );
  return (
    <li className="space-y-1.5 py-3">
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
        <div className="min-w-0 text-sm font-medium">
          {first.name}
          {shop}
        </div>
        <div className="ml-auto flex items-center gap-1.5">
          {!byLine && price(first, first.priceKey, first.name)}
          {units.length > 1 ? (
            <NativeSelect
              className="w-24 sm:w-32"
              value={per}
              aria-label={t('order.col.per')}
              onChange={(e) => {
                const next = e.target.value as PriceUnit;
                setChosen(next);
                doing.now('price', reprice(lines, next));
              }}
            >
              {units.map((x) => (
                <option key={x} value={x}>
                  / {priceUnit(x)}
                </option>
              ))}
            </NativeSelect>
          ) : (
            <span className="w-24 pl-2 text-xs text-muted-foreground sm:w-32">/ {priceUnit(units[0]!)}</span>
          )}
        </div>
      </div>
      <ul className="space-y-1 text-sm">
        {lines.map((l) => (
          <li key={l.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-mono">
              {sizeOf(l, u) && `${sizeOf(l, u)} × `}
              <strong className="font-semibold">{count(l)}</strong>
            </span>
            <span className="text-xs text-muted-foreground">{amount(l)}</span>
            <span className="ml-auto flex items-center gap-2">
              {l.total != null && (
                <span className="font-mono text-xs" title={l.usual?.clause}>
                  {l.usual ? money({ total: l.total, isAbout: true }) : `${fmt(l.total, 2)} ${currency}`}
                </span>
              )}
              {byLine && price(l, l.id, `${first.name} ${sizeOf(l, u)}`)}
            </span>
          </li>
        ))}
      </ul>
    </li>
  );
}

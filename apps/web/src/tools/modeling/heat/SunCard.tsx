import { Check, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { SKY_FACES, type HeatReport } from '@buildkit/framing';
import { Fold } from '@/components/fold';
import { currentLocale } from '@/i18n';
import { fmt } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Section } from '../ui';
import { Asked } from './LossesCard';
import { months } from './axis';
import { NumberTable } from './NumberTable';
import { useHeatUnits, useHours } from './report';

const [FROM, TO] = [4, 22];
const WINTER = [9, 10, 11, 0, 1, 2, 3];
const WAYS = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'] as const;
/** 5.5 as "5:30". */
const clock = (h: number) => {
  const all = Math.round(h * 60);
  return `${Math.floor(all / 60)}:${String(all % 60).padStart(2, '0')}`;
};

/** When the sun shines through every window, on the day the code asks about. */
export function SunCard({ r }: { r: HeatReport }) {
  const { t } = useTranslation('heat');
  const units = useHeatUnits(r.code);
  const hours = useHours();
  const windows = r.units.filter((x) => x.sun);
  const { want, ok } = r.sun;
  const best = Math.max(...windows.map((x) => x.sun!.hours));
  const day = new Intl.DateTimeFormat(currentLocale(), { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(
    new Date(Date.UTC(2023, 0, r.sun.day)),
  );
  const heat = WINTER.reduce((s, m) => s + r.months[m]!.sun, 0);
  const Icon = ok ? Check : X;
  return (
    <Section title={t('sun.title')}>
      {windows.length > 0 && (
        <>
          <p className="flex gap-1.5 text-sm">
            {want && <Icon className={cn('mt-0.5 size-4 shrink-0', ok ? 'text-ok' : 'text-err')} />}
            <span>
              {want ? t(ok ? 'sun.ok' : 'sun.bad', { is: hours(best), day, want: hours(want.hours) }) : t('sun.free', { day })}{' '}
              {t('sun.heat', { value: units.energy(heat) })}
            </span>
          </p>
          <ul className="space-y-2 text-sm">
            {windows.map(({ unit, sun }) => (
              <li
                key={unit.id}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 sm:grid-cols-[13rem_minmax(0,1fr)_6rem]"
              >
                <span className="truncate first-letter:uppercase">
                  {t('sun.window', { side: t(`side.${unit.side}`), way: t(`sun.ways.${WAYS[Math.round(sun!.looks / 45) % 8]!}`) })}
                </span>
                <span className="relative h-3 rounded-sm bg-muted max-sm:order-last max-sm:col-span-2">
                  {sun!.spells.map(([a, b]) => (
                    <span
                      key={a}
                      title={t('sun.spells', { from: clock(a), to: clock(b) })}
                      className="absolute inset-y-0 rounded-sm bg-[var(--chart-warm)]"
                      style={{ left: `${((a - FROM) / (TO - FROM)) * 100}%`, width: `${((b - a) / (TO - FROM)) * 100}%` }}
                    />
                  ))}
                </span>
                <span className="text-right font-mono text-xs">{sun!.hours ? hours(sun!.hours) : t('sun.never')}</span>
              </li>
            ))}
            <li aria-hidden className="grid text-xs text-muted-foreground sm:grid-cols-[13rem_minmax(0,1fr)_6rem] sm:gap-x-3">
              <span className="relative h-4 sm:col-start-2">
                {[6, 12, 18].map((h) => (
                  <span key={h} className="absolute -translate-x-1/2 font-mono" style={{ left: `${((h - FROM) / (TO - FROM)) * 100}%` }}>
                    {h}:00
                  </span>
                ))}
              </span>
            </li>
          </ul>
          {want && (
            <p className="text-xs text-muted-foreground">
              <Asked by={want.ref} />
            </p>
          )}
        </>
      )}
      <Sky r={r} />
    </Section>
  );
}

/** What the sun gives at this latitude, whatever the house is like. */
function Sky({ r }: { r: HeatReport }) {
  const { t } = useTranslation('heat');
  const units = useHeatUnits(r.code);
  const { sky } = r.sun;
  const whole = (v: number) => fmt(v, 0);
  const onArea = units.field('energyPerArea');
  const sun = (v: number) => fmt(onArea.shown(v), onArea.digits);
  const year = SKY_FACES.map((k) => sky.months.reduce((s, m) => s + m[k], 0));
  return (
    <Fold title={t('sun.sky', { lat: fmt(r.weather.lat, 1) })} note={units.energyPerArea(year[0]!)}>
      <p>{t('sun.noon', { summer: whole(sky.noon.summer), winter: whole(sky.noon.winter) })}</p>
      <NumberTable
        head={[t('year.col.month'), ...SKY_FACES.map((k) => t(`sun.faces.${k}`))]}
        rows={[
          ...months('short').map((name, m) => ({ name, cells: SKY_FACES.map((k) => sun(sky.months[m]![k])) })),
          { name: t('sun.year'), cells: year.map(sun), isMine: true },
        ]}
      />
      <p className="text-xs text-muted-foreground">{t('sun.skyHint', { unit: onArea.unit })}</p>
    </Fold>
  );
}

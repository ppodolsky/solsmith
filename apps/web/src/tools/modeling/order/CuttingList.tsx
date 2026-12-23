import { useTranslation } from 'react-i18next';
import type { Bin, StickTakeoff, Takeoff } from '@buildkit/framing';
import { fmt } from '@/lib/format';
import { useUnits } from '../model/derived';
import { Section } from '../ui';

/** Pieces by length, and how to get them out of the sticks bought. */
export function CuttingList({ take }: { take: Takeoff }) {
  const { t } = useTranslation('framing');
  // piles come whole
  const sticks = take.sticks.filter((s) => !s.material.pile);
  if (!sticks.length) return null;
  return (
    <Section title={t('cut.title')}>
      <p className="text-xs text-muted-foreground">{t('cut.hint')}</p>
      <div className="space-y-6">
        {sticks.map((s) => (
          <Stick key={s.material.id} s={s} />
        ))}
      </div>
    </Section>
  );
}

function Stick({ s }: { s: StickTakeoff }) {
  const { t } = useTranslation('framing');
  const u = useUnits();
  return (
    <section className="space-y-2" aria-label={u.name(s.material)}>
      <h3 className="flex flex-wrap items-baseline gap-x-3 text-sm font-medium">
        {u.name(s.material)}
        <span className="text-xs font-normal text-muted-foreground">
          {t('cut.waste', { value: fmt(s.waste * 100, 0) })}
          {u.units === 'ftin' && s.boardFeet > 0 && ` · ${t('cut.boardFeet', { value: fmt(s.boardFeet, 0) })}`}
        </span>
      </h3>
      <ul className="flex flex-wrap gap-1.5 text-xs">
        {s.cuts.map((c) => (
          <li key={c.length} className="rounded-md bg-muted px-2 py-1">
            <span className="font-mono font-medium">
              {u.bare(c.length)} × {c.count}
            </span>{' '}
            <span className="text-muted-foreground">{c.roles.map((r) => t(`role.${r}`).toLowerCase()).join(', ')}</span>
          </li>
        ))}
      </ul>
      <ul className="space-y-1">
        {sameBins(s.packing.bins).map(({ bin, count }) => (
          <Bar key={binKey(bin)} bin={bin} count={count} longest={s.packing.bins[0]!.stock} />
        ))}
      </ul>
    </section>
  );
}

const binKey = (b: Bin) => `${b.stock}:${b.pieces.map((p) => p.length).join('+')}`;

/** Sticks cut the same way, counted. */
function sameBins(bins: readonly Bin[]): { bin: Bin; count: number }[] {
  const by = new Map<string, { bin: Bin; count: number }>();
  for (const bin of bins) {
    const same = by.get(binKey(bin));
    if (same) same.count++;
    else by.set(binKey(bin), { bin, count: 1 });
  }
  return [...by.values()];
}

function Bar({ bin, count, longest }: { bin: Bin; count: number; longest: number }) {
  const { t } = useTranslation('framing');
  const u = useUnits();
  const rest = bin.stock - bin.used;
  const text = bin.pieces.map((p) => u.bare(p.length)).join(' + ');
  return (
    <li className="grid grid-cols-[5.5rem_minmax(0,1fr)] items-center gap-2 text-xs">
      <span className="font-mono">
        {u.long(bin.stock)} × {count}
      </span>
      <div
        className="flex h-6 overflow-hidden rounded border bg-background"
        style={{ width: `${(bin.stock / longest) * 100}%` }}
        role="img"
        aria-label={t('cut.bar', { pieces: text, rest: u.bare(rest) })}
      >
        {bin.pieces.map((p) => (
          <span
            key={p.id}
            className="grid min-w-0 place-items-center overflow-hidden border-r border-foreground/40 bg-primary/20 font-mono text-[10px] leading-none"
            style={{ width: `${(p.length / bin.stock) * 100}%` }}
          >
            {p.length / longest > 0.09 ? u.bare(p.length) : ''}
          </span>
        ))}
        {rest / longest > 0.12 && (
          <span className="grid flex-1 place-items-center font-mono text-[10px] leading-none text-muted-foreground">{u.bare(rest)}</span>
        )}
      </div>
    </li>
  );
}

import { useTranslation } from 'react-i18next';
import { type Check, type CheckKind, type PartVerdict } from '@buildkit/framing';
import { SDPWS } from '@buildkit/norms';
import { fmt } from '@/lib/format';
import { find } from '@/project/store';
import { useUnits } from '../model/derived';
import { useLoadUnits } from './site';

/** What a verdict says about its parts, in words. */

type Said = string | false | 0 | null | undefined;

/** What would do in place of a part that does not hold. */
export function useFixes(): (p: PartVerdict) => string[] {
  const { t } = useTranslation('loads');
  const u = useUnits();
  const name = (id: string) => {
    const m = find(id);
    return m ? u.name(m) : id;
  };
  const wall = (p: PartVerdict) =>
    p.closer
      ? t(`verdict.whole.${p.closer <= SDPWS.joined.value ? 'twin' : 'nails'}`, { value: u.about(p.closer) })
      : t('verdict.whole.wall');
  const pile = (p: PartVerdict): Said[] => [
    p.apart && t('verdict.pile.apart', { value: u.atLeast(p.apart.least) }),
    p.longer && t('verdict.pile.longer', { value: u.atLeast(p.longer) }),
    p.more && t('verdict.pile.more', { value: String(p.more) }),
    p.better && t('verdict.pile.better', { name: name(p.better), value: u.atLeast(p.betterLength ?? 0) }),
    !p.apart && !p.longer && !p.better && !p.more && t('verdict.pile.none'),
  ];
  const pad = (p: PartVerdict): Said[] => [
    p.better && t('verdict.pad.better', { name: name(p.better) }),
    p.more && t('verdict.pad.more', { value: String(p.more), was: String(p.count) }),
    t('verdict.pad.none'),
  ];
  const stick = (p: PartVerdict): Said[] => [
    p.better ? t('verdict.better', { name: name(p.better) }) : t('verdict.noBetter'),
    p.closer &&
      t(`verdict.closer.${p.kind === 'rafter' || p.kind === 'joist' ? p.kind : p.kind === 'board' ? 'joist' : 'beam'}`, {
        value: u.atMost(p.closer),
      }),
  ];
  const ways = (p: PartVerdict): Said[] => {
    if (p.kind === 'box') return [t('verdict.whole.box')];
    if (p.kind === 'wall') return [wall(p)];
    return p.kind === 'pile' ? pile(p) : p.kind === 'pad' ? pad(p) : stick(p);
  };
  return (p) => ways(p).filter((x): x is string => !!x);
}

export const STRESS: readonly CheckKind[] = ['bending', 'shear', 'compression', 'crushing'];
export const PER_LENGTH: readonly CheckKind[] = ['wall', 'rack'];
const AT_LEAST: readonly CheckKind[] = ['depth', 'frost', 'apart'];
const AT_MOST: readonly CheckKind[] = ['reach', 'over'];

/** What a check found against what is allowed. */
export function useValues(): (c: Check) => string {
  const { t } = useTranslation('loads');
  const l = useLoadUnits();
  const u = useUnits();
  const part = (v: number) => `1/${v > 9999 ? '9999+' : fmt(v, 0)}`;
  return ({ kind, unit, ...c }) => {
    const both = (of: (v: number) => string) => ({ value: of(c.value), allowed: of(c.allowed) });
    if (kind === 'sag') return t('verdict.sagLine', both(part));
    if (AT_LEAST.includes(kind)) return t('verdict.depthLine', both(u.len));
    if (AT_MOST.includes(kind)) return t('verdict.reachLine', both(u.len));
    if (kind === 'plan') return t('verdict.reachLine', both(u.area));
    if (unit) return t(`verdict.shakeLine.${unit}`, both(unit === 'span' ? u.len : (v) => fmt(v, 1)));
    return t('verdict.stressLine', both(STRESS.includes(kind) ? l.stress : PER_LENGTH.includes(kind) ? l.line : l.force));
  };
}

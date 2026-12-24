import { useTranslation } from 'react-i18next';
import { isPad, sizeOf, type Choice, type Design, type Member, type Problem, type Role } from '@buildkit/framing';
import { fmt } from '@/lib/format';
import { find } from '@/project/store';
import { useCurrency, useUnits } from '../model/derived';

/** "about 48,000 ₽" */
export function useMoney(): (cost: { readonly total: number; readonly isAbout: boolean }) => string {
  const { t } = useTranslation('framing');
  const currency = useCurrency();
  return ({ total, isAbout }) => {
    // what is only about right is not said to the last coin
    const step = isAbout ? 10 ** Math.max(0, Math.floor(Math.log10(Math.max(1, total))) - 2) : 1;
    const value = `${fmt(Math.round(total / step) * step, 0)}\u00a0${currency}`; // the sign stays with its number
    return isAbout ? t('worked.about', { value }) : value;
  };
}

/** What stands in the way of a design, and what would help. */
export function useProblem(): (problems: readonly Problem[]) => string {
  const { t } = useTranslation(['framing', 'loads']);
  return (problems) => {
    const parts = problems.filter((p) => p.code === 'part');
    // the worst of its own parts, or else what it stands on
    const [worst] = [...parts].sort((a, b) => Number(b.isOwn) - Number(a.isOwn) || b.use - a.use);
    if (worst) {
      const { kind, check } = worst;
      const way =
        kind === 'box' || kind === 'wall'
          ? `${t(`loads:verdict.whole.${kind}`)}.`
          : t(
              `framing:worked.way.${check === 'heave' || check === 'apart' || check === 'over' || check === 'plan' ? check : kind === 'stud' || kind === 'batten' ? 'other' : kind}`,
            );
      return `${t(`loads:verdict.part.${kind}`)}: ${lower(t(`loads:verdict.fails.${check}`))} ${way}`;
    }
    const [first] = problems.filter((p) => p.code !== 'joint');
    if (first?.code === 'doubt') return first.what === 'openSide' ? t('framing:worked.openSide') : t(`loads:verdict.doubt.${first.what}`);
    return t(first?.code === 'long' ? 'framing:worked.long' : 'framing:specError.other');
  };
}
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
export const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Roles worth a word in the summary of a design, with the field that says how far apart they are. */
const TOLD = { joist: 'joistSpacing', rafter: 'rafterSpacing', beam: null, post: null, stud: 'studSpacing', header: null, pile: null } as const satisfies Partial<Record<Role, string | null>>; // prettier-ignore

/** A design in a line: what its parts are made of, and how far apart they are. */
export function useSummary(): (d: Design<Choice>) => string {
  const { t } = useTranslation('framing');
  const u = useUnits();
  return ({ items, choice }) => {
    const sticks = items.filter((i): i is Member => i.kind === 'member');
    const told = (Object.keys(TOLD) as (keyof typeof TOLD)[]).flatMap((role) => {
      const alike = sticks.filter((m) => m.role === role);
      const [one] = alike;
      const m = one && find(one.material);
      // floors of houses are not told about
      if (role === 'joist' && !sticks.some((x) => x.role === 'decking')) return [];
      if (!m) return [];
      const by = TOLD[role];
      const step = by ? choice[by] : 0;
      const long = Math.hypot(one.end.x - one.start.x, one.end.y - one.start.y, one.end.z - one.start.z);
      const size = sizeOf(m, u.units).replace(/ \(.*\)$/, '');
      return [
        t(`worked.${isPad(m) ? 'pad' : role}`, { size, step: u.len(Number(step ?? 0)), long: u.len(long), value: String(alike.length) }),
      ];
    });
    return upper(told.join(', '));
  };
}

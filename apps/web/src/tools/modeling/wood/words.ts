import { useTranslation } from 'react-i18next';
import type { GuardGroup, Guarded, Protection, Why } from '@buildkit/framing';
import { DOCS } from '@buildkit/norms';
import { currentLocale } from '@/i18n';
import { useProject } from '@/project/store';
import { useUnits } from '../model/derived';
import { protectionFor } from '../model/protection';

/** Where the wood of the project stands and what it gets, or would get. */
export const useProtection = (): Protection => protectionFor(useProject((s) => s.model));

export interface WoodWords {
  /** "69 l of preservative and 9 l of stain"; null when nothing is needed. */
  amounts: (p: Protection) => string | null;
  /** Where something is: "outside, 150 mm above the ground". */
  why: (why: Why, above: number) => string;
  /** What it gets: "preservative, stain". */
  what: (g: Pick<GuardGroup | Guarded, 'base' | 'out' | 'in'>, grade?: string) => string;
  /** Documents, each named once. */
  docs: (p: readonly { readonly ref: { readonly doc: keyof typeof DOCS } | null }[]) => string;
  list: (items: readonly string[]) => string;
}

export function useWoodWords(): WoodWords {
  const { t } = useTranslation('wood');
  const u = useUnits();
  const list = (items: readonly string[]) => new Intl.ListFormat(currentLocale(), { type: 'conjunction' }).format(items);
  return {
    list,
    amounts: (p) => {
      // a little of it for cut ends says nothing of how much work there is
      const main = p.coats.filter((c) => c.id !== 'ends');
      const all = main.map((c) => t('amount', { volume: u.liquid(c.volume * 1000), what: t(`of.${c.id}`) }));
      return all.length ? list(all) : null;
    },
    why: (why, above) => t(`why.${why}`, { above: u.len(above) }),
    what: (g, grade) => {
      const base = g.base === 'pressure' && grade ? `${t('name.pressure')} (${grade})` : t(`name.${g.base}`);
      const coats = [g.out, g.in].flatMap((id) => (id ? [t(`name.${id}`)] : []));
      return [...(g.base === 'none' && coats.length ? [] : [base]), ...coats].join(', ');
    },
    docs: (all) => [...new Set(all.flatMap(({ ref }) => (ref ? [DOCS[ref.doc].number] : [])))].join(', '),
  };
}

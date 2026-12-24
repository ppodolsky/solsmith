import { DECKING, IRC_DECK } from '@buildkit/norms';
import { FOOT, inches } from '@buildkit/geometry/units';
import type { DeckSpec, StickMaterial } from '../materials';
import type { BuiltInId } from './types';

/** Boards that terraces are laid with, as shops of each country sell them. */
const larch = { en: 'Decking, larch', ru: 'Доска террасная, лиственница' };
const pine = { en: 'Decking, treated pine', ru: 'Доска террасная, пропитанная сосна' };
const softwood = { en: 'Decking, treated softwood', ru: 'Доска террасная, пропитанная хвойная' };
const merbau = { en: 'Decking, merbau', ru: 'Доска террасная, мербау' };
const composite = { en: 'Decking, composite, hollow', ru: 'Доска террасная из ДПК, пустотелая' };

const { thin, thick } = IRC_DECK.boards.value;
const ROUND = { mm: 400, us: thin } as const;
/** How wood is laid: gaps between boards that dry and swell, and joists by how thick the boards are. */
const ofWood = (t: number, step: keyof typeof ROUND = 'mm', gap: readonly [number, number] = [5, 10]): DeckSpec => ({
  gap,
  reach: t >= 36 ? (step === 'mm' ? 600 : thick) : ROUND[step],
  by: 'screws',
  lasts: 'pressure',
  ...(step === 'us' && { isTabled: true }),
});
const { least, most } = DECKING.larch.value;
const OF_LARCH = (t: number): DeckSpec => ({ ...ofWood(t, 'mm', [least, most]), lasts: 'durable' });
/** Composite needs its joists closer; the clips between its boards set the gap. */
const ofComposite = (reach: number = DECKING.reach.value): DeckSpec => ({
  gap: [DECKING.gaps.value.boards, DECKING.gaps.value.boards],
  reach,
  by: 'clips',
  isTabled: true,
});

type Board = Omit<StickMaterial, 'kind' | 'basis' | 'deck'> & { readonly deck: DeckSpec };
const board = (b: Board): StickMaterial => ({ kind: 'stick', basis: 'typical', ...b });
/** Of plastic with flour: hollow boards weigh so much a metre. */
const plastic = { label: composite, substance: 'plastic', stuff: 'plastic' } as const;

export const DECK_BOARDS: Readonly<Record<BuiltInId, readonly StickMaterial[]>> = {
  ru: [
    board({ id: 'ru-deck-larch-30x140', label: larch, width: 30, height: 140, stock: [3000, 4000], deck: OF_LARCH(30) }),
    board({ id: 'ru-deck-pine-28x140', label: pine, width: 28, height: 140, stock: [3000, 4000, 6000], deck: ofWood(28) }),
    board({ id: 'ru-deck-wpc-27x139', ...plastic, width: 27, height: 139, mass: 2.9, stock: [3000, 4000], deck: ofComposite() }),
  ],
  eu: [
    board({ id: 'eu-deck-larch-28x145', label: larch, width: 28, height: 145, stock: [3000, 4000, 5000], deck: OF_LARCH(28) }),
    board({ id: 'eu-deck-pine-28x145', label: pine, width: 28, height: 145, stock: [3000, 4000, 5000], deck: ofWood(28) }),
    board({ id: 'eu-deck-wpc-26x145', ...plastic, width: 26, height: 145, mass: 3, stock: [3000, 4000, 5000], deck: ofComposite() }),
  ],
  uk: [
    board({ id: 'uk-deck-28x145', label: softwood, width: 28, height: 145, stock: [3600, 4800], deck: ofWood(28) }),
    board({ id: 'uk-deck-wpc-25x146', ...plastic, width: 25, height: 146, mass: 3, stock: [3600], deck: ofComposite() }),
  ],
  us: northern(),
  ca: northern(),
  au: [
    board({ id: 'au-deck-pine-90x22', label: pine, width: 22, height: 90, stock: [2400, 3000, 3600, 4800, 5400], deck: { ...ofWood(22, 'mm', [3, 6]), reach: 450, isTabled: true } }), // prettier-ignore
    board({ id: 'au-deck-merbau-90x19', label: merbau, width: 19, height: 90, stock: [2100, 2700, 3300, 3900, 4500], deck: { ...ofWood(19, 'mm', [3, 6]), reach: 450, isTabled: true, lasts: 'durable' } }), // prettier-ignore
    board({ id: 'au-deck-wpc-137x23', ...plastic, width: 23, height: 137, mass: 3, stock: [5400], deck: ofComposite() }),
  ],
};

function northern(): StickMaterial[] {
  const ft = (...n: number[]) => n.map((x) => x * FOOT);
  return [
    board({
      ...{ id: 'na-deck-54x6', label: pine, width: inches(1), height: inches(5.5), nominal: { thickness: 1.25, width: 6 } },
      ...{ stock: ft(8, 10, 12, 16), deck: ofWood(25, 'us', [3, 6]) },
    }),
    board({
      ...{ id: 'na-deck-2x6', label: pine, width: inches(1.5), height: inches(5.5), nominal: { thickness: 2, width: 6 } },
      ...{ stock: ft(8, 10, 12, 16), deck: ofWood(38, 'us', [3, 6]) },
    }),
    board({
      ...{ id: 'na-deck-wpc-1x55', ...plastic, label: { en: 'Decking, composite', ru: 'Доска террасная из ДПК' } },
      ...{ width: inches(15 / 16), height: inches(5.5), mass: 3, stock: ft(12, 16, 20), deck: ofComposite(thin) },
    }),
  ];
}
/** What a terrace is laid with until somebody says more. */
export const usualDecking = (region: BuiltInId): string => DECK_BOARDS[region][0]!.id;

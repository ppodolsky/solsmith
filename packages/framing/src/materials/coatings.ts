import type { CoatingId } from '@buildkit/physics';
import type { CodeId } from '@buildkit/norms';
import type { Localized } from './materials';

/** Paints and preservatives as they stand in shops: what to ask for, and the litres of a can. */
interface Product {
  readonly label: Localized;
  /** In litres, ascending. Typical of the makers in `COATINGS`; ask the supplier. */
  readonly cans: readonly number[];
}
const metric = (en: string, ru: string, ...cans: readonly number[]): Product => ({ label: { en, ru }, cans });

export const PRODUCTS: Readonly<Record<CoatingId, Product>> = {
  antiseptic: metric('Wood preservative that does not wash out, ready to use', 'Антисептик невымываемый, готовый раствор', 5, 10, 20),
  fire: metric('Fire and rot protection for wood, group II', 'Огнебиозащита для древесины, II группа', 5, 10, 20),
  ends: metric('End-grain preservative', 'Защита торцов', 0.75, 2.5, 5),
  stain: metric('Exterior wood stain, semi-transparent', 'Лазурь для дерева, для наружных работ', 0.9, 2.7, 9),
  primer: metric('Oil primer for wood outside', 'Грунт для дерева, для наружных работ', 0.9, 2.7, 9),
  paint: metric('Exterior wood paint', 'Краска фасадная для дерева', 0.9, 2.7, 9, 18),
  oil: metric('Exterior wood oil, pigmented', 'Масло для дерева, для наружных работ', 0.9, 2.7, 9),
  tar: metric('Pine tar', 'Дёготь сосновый', 0.9, 2.7, 9),
  varnish: metric('Clear water-borne lacquer for panels', 'Лак для вагонки, прозрачный, на водной основе', 0.9, 2.7, 9),
  white: metric('White water-borne lacquer for panels', 'Лак для вагонки, белый, на водной основе', 0.9, 2.7, 9),
  floorOil: metric('Hard wax oil for floors', 'Масло с твёрдым воском для пола', 0.75, 2.5, 10),
  floorLacquer: metric('Floor lacquer, water-borne', 'Лак для пола, на водной основе', 0.9, 2.7, 9),
};

/** Litres in a US gallon. */
export const GALLON = 3.785411784;
/** A quart, a gallon and a pail of five: what North America sells everything in. */
const GALLONS = [0.25, 1, 5].map((g) => g * GALLON);
export const cansOf = (id: CoatingId, code: CodeId): readonly number[] => (code === 'us' ? GALLONS : PRODUCTS[id].cans);

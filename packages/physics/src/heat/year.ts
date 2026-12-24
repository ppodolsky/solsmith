import { COLD } from '../matter/heat';

/** A year of heating month by month, by ISO 52016-1 (the monthly method of ISO 13790). */
export interface Month {
  /** Mean °C outside, and how many days. */
  readonly outside: number;
  readonly days: number;
  /** kWh from the sun and from the people and things inside. */
  readonly gains: number;
}
export interface House {
  /** W for every kelvin, through surfaces and with air. */
  readonly loss: number;
  /** Wh for every kelvin the house itself has to be warmed. */
  readonly capacity: number;
  readonly inside: number;
}

/** kWh a heater has to give in every month; what the sun gives too much is not saved up. */
export function heating(h: House, months: readonly Month[]): number[] {
  return months.map((m) => {
    const lost = (h.loss * (h.inside - m.outside) * m.days * 24) / 1000;
    if (lost <= 0) return 0;
    const share = m.gains / lost;
    const a = 1 + h.capacity / h.loss / 15;
    const used = share <= 0 ? 0 : Math.abs(share - 1) < 1e-6 ? a / (a + 1) : (1 - share ** a) / (1 - share ** (a + 1));
    return Math.max(0, lost - used * m.gains);
  });
}

/**
 * K by which it is colder than `level`, on average over a month whose mean is `mean` and whose hours
 * scatter round it by `spread`: times its hours, the kelvin-hours below that level.
 */
export function below(level: number, mean: number, spread: number): number {
  if (spread <= 0) return Math.max(0, level - mean);
  const z = (level - mean) / spread;
  return spread * (Math.exp((-z * z) / 2) / Math.sqrt(2 * Math.PI) + z * normal(z));
}
/** How far the hours of the coldest month scatter, K, told by the coldest days of the place. */
export const spreadOf = (coldest: number, design: number): number =>
  Math.min(COLD.spread.value.most, Math.max(COLD.spread.value.least, (coldest - design) / COLD.rare.value));

/** Share of a normal distribution under z (Abramowitz and Stegun, 26.2.17). */
function normal(z: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const tail =
    (Math.exp((-z * z) / 2) / Math.sqrt(2 * Math.PI)) *
    t *
    (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return z >= 0 ? 1 - tail : tail;
}

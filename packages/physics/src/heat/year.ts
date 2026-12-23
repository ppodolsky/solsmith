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

/** How lengths are shown and typed. Everything is kept in millimetres. */
export type LengthUnits = 'mm' | 'ftin';
export const LENGTH_UNITS: readonly LengthUnits[] = ['mm', 'ftin'];

const INCH = 25.4;
/** m³ in a board foot (1 ft × 1 ft × 1 in). */
export const BOARD_FOOT = 0.3048 * 0.3048 * 0.0254;
/** m² and m³ in a square and a cubic foot. */
export const FT2 = 0.3048 ** 2;
export const FT3 = 0.3048 ** 3;

/** 3820.7 mm → `12' 6 7/16"`, to the nearest 1/16 inch. */
export function feetInches(mm: number): string {
  const sixteenths = Math.round((Math.abs(mm) / INCH) * 16);
  const feet = Math.floor(sixteenths / 192);
  const rest = sixteenths - feet * 192;
  const [inches, frac] = [Math.floor(rest / 16), rest % 16];
  let text = '';
  if (frac) {
    const by = [8, 4, 2, 1].find((k) => frac % k === 0)!;
    text = `${frac / by}/${16 / by}`;
  }
  const inch = rest || !feet ? `${[inches || !text ? inches : '', text].filter((x) => x !== '').join(' ')}"` : '';
  return `${mm < 0 && sixteenths ? '-' : ''}${[feet ? `${feet}'` : '', inch].filter(Boolean).join(' ')}`;
}

/**
 * Reads a length typed in feet and inches: `12' 6 1/2"`, `6-1/2`, `12'`, `78.5`; a bare number is
 * inches, and "mm" or "m" after it is taken at its word. Null when it is anything else.
 */
export function parseFeetInches(text: string): number | null {
  const s = text
    .trim()
    .toLowerCase()
    .replace(',', '.')
    .replace(/[′’`]|ft\.?|feet|foot/g, "'")
    .replace(/[″”“]|''|in\.?(ch(es)?)?$/g, '"')
    .replace(/[−–]/g, '-');
  const metric = /^(-?)\s*(\d+(?:[.,]\d+)?)\s*(mm|cm|m)$/.exec(s);
  if (metric) return (metric[1] ? -1 : 1) * Number(metric[2]!.replace(',', '.')) * { mm: 1, cm: 10, m: 1000 }[metric[3] as 'mm'];
  const m = /^(-?)\s*(?:(\d+(?:\.\d+)?)\s*'\s*-?\s*)?(?:(\d+(?:\.\d+)?)?(?:[\s-]*(\d+)\s*\/\s*(\d+))?\s*"?)?$/.exec(s);
  if (!m) return null;
  const [, sign, feet] = m;
  let [, , , whole, top, bottom] = m;
  if (feet == null && whole == null && top == null) return null;
  // "11/16" alone: the pattern has taken a digit of the fraction for whole inches
  const plain = /^-?\s*(?:[\d.]+\s*'\s*-?\s*)?(\d+)\s*\/\s*(\d+)\s*"?$/.exec(s);
  if (plain) [whole, top, bottom] = [undefined, plain[1], plain[2]];
  if (top != null && !Number(bottom)) return null;
  const inches = Number(feet ?? 0) * 12 + Number(whole ?? 0) + (top != null ? Number(top) / Number(bottom) : 0);
  return (sign ? -1 : 1) * inches * INCH;
}

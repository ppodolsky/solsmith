import { INCH, inches } from '@buildkit/geometry/units';

/** How lengths are shown and typed. Everything is kept in millimetres. */
export type LengthUnits = 'mm' | 'ftin';
export const LENGTH_UNITS: readonly LengthUnits[] = ['mm', 'ftin'];

/** How finely lengths are shown to people who use feet: a tape has sixteenths. */
const TAPE = 16;
/** Sizes smaller than this are what things are made and sold in, down to 1/64 inch. */
const SMALL = 2 * INCH;

/** A length in so many parts of an inch: `12' 6 7/16"`. */
function inParts(mm: number, parts: number): string {
  const all = Math.round((Math.abs(mm) / INCH) * parts);
  const [feet, rest] = [Math.floor(all / (12 * parts)), all % (12 * parts)];
  const [whole, over] = [Math.floor(rest / parts), rest % parts];
  let [top, bottom] = [over, parts];
  while (top && top % 2 === 0) [top, bottom] = [top / 2, bottom / 2];
  const inch = [whole || (!top && !feet) ? whole : '', top ? `${top}/${bottom}` : ''].filter((x) => x !== '').join(' ');
  return `${mm < 0 && all ? '-' : ''}${[feet ? `${feet}'` : '', inch && `${inch}"`].filter(Boolean).join(' ')}`;
}
/** Whether a length is a whole number of such parts of an inch, give or take so many mm. */
const isIn = (mm: number, parts: number, off: number) => Math.abs(mm - (Math.round((mm / INCH) * parts) / parts) * INCH) <= off;

/**
 * 3820.7 mm → `12' 6 7/16"`: to the nearest 1/16 inch, as on a tape. Small sizes that are a round
 * number of 32nds or 64ths say so: a sheet of 15/32" is not half an inch.
 */
export function feetInches(mm: number): string {
  if (Math.abs(mm) >= SMALL || isIn(mm, TAPE, 0.05)) return inParts(mm, TAPE);
  return inParts(mm, isIn(mm, 32, 0.05) ? 32 : isIn(mm, 64, 0.002) ? 64 : TAPE);
}

/**
 * A mark on a tape: whole millimetres or sixteenths, and finer only where the mark is finer, down to a
 * tenth or 1/64 inch. Without a unit in millimetres.
 */
export function markText(mm: number, units: LengthUnits): string {
  if (units === 'mm') return String(Math.round(mm * 10) / 10);
  return inParts(mm, [TAPE, 32].find((parts) => isIn(mm, parts, 0.05)) ?? 64);
}

/** The length to cut something at: up to the next mark of the tape, but no hair over a mark is one more. */
export const cutMark = (mm: number, units: LengthUnits): number =>
  units === 'mm' ? Math.ceil(mm - 0.01) : inches(Math.ceil(((mm - 0.05) / INCH) * TAPE) / TAPE);

/**
 * How thick something is, or its Ø, without a unit in millimetres: what is thinner than any fraction
 * of a tape is in thousandths of an inch, as steel sheet and films are sold.
 */
export function thicknessText(mm: number, units: LengthUnits): string {
  if (units === 'mm') return String(Math.round(mm * (mm < 1 ? 100 : 10)) / (mm < 1 ? 100 : 10));
  return mm > 0 && mm < INCH / TAPE - 0.05 ? `${Math.max(1, Math.round((mm / INCH) * 1000))} mil` : feetInches(mm);
}

/**
 * The text of a field with a length in feet and inches. What was typed comes back as it was: a
 * fraction down to 1/64, or decimals of an inch. Only a length that no such text has, as one set in
 * millimetres, is shown to the nearest 1/16.
 */
export function feetInchesTyped(mm: number): string {
  const same = (text: string) => Math.abs((parseFeetInches(text) ?? NaN) - mm) < 1e-6;
  for (const parts of [16, 32, 64]) {
    const text = inParts(mm, parts);
    if (same(text)) return text;
  }
  const all = Math.abs(mm) / INCH;
  const feet = Math.floor(all / 12 + 1e-9);
  const rest = String(Math.round((all - feet * 12) * 1e4) / 1e4);
  const text = `${mm < 0 ? '-' : ''}${feet ? `${feet}' ` : ''}${rest}"`;
  return same(text) ? text : inParts(mm, TAPE);
}

/**
 * Reads a length typed in feet and inches: `12' 6 1/2"`, `6-1/2`, `12'`, `78.5`; a bare number is
 * inches, and "mm", "m" or "mil" after it is taken at its word. Null when it is anything else.
 */
export function parseFeetInches(text: string): number | null {
  const s = text
    .trim()
    .toLowerCase()
    .replace(',', '.')
    .replace(/[′’`]|ft\.?|feet|foot/g, "'")
    .replace(/[″”“]|''|in\.?(ch(es)?)?$/g, '"')
    .replace(/[−–]/g, '-');
  const mil = /^(\d+(?:\.\d+)?)\s*mils?$/.exec(s);
  if (mil) return inches(Number(mil[1]) / 1000);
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
  const all = Number(feet ?? 0) * 12 + Number(whole ?? 0) + (top != null ? Number(top) / Number(bottom) : 0);
  return (sign ? -1 : 1) * inches(all);
}

import { currentLocale } from '@/i18n';

const nf = new Map<string, Intl.NumberFormat>();

/** 2,929.5 (en) / 2 929,5 (ru) — grouped, up to `digits` decimals, in the current language. */
export function fmt(v: number, digits = 1): string {
  const locale = currentLocale();
  const key = `${locale}:${digits}`;
  let f = nf.get(key);
  if (!f) nf.set(key, (f = new Intl.NumberFormat(locale, { maximumFractionDigits: digits })));
  const text = f.format(v);
  return /[1-9]/.test(text) ? text : f.format(0); // no "-0"
}

/** "3 years" / "3 года", with the word as the number wants it. */
export const years = (n: number): string =>
  new Intl.NumberFormat(currentLocale(), { style: 'unit', unit: 'year', unitDisplay: 'long' }).format(n);

/** The decimal separator of the current language ("." or ","), for editable numbers. */
export const decimalSeparator = (): string => (1.5).toLocaleString(currentLocale()).charAt(1);

/** Nobody types a longer number than this; what has more digits was calculated. */
const TYPED = 8;
/**
 * A number for a field to edit: with as many decimals as it takes to be the number itself, so that
 * what was typed comes back as it was; one that no short text has is rounded to `digits`.
 */
export function typedText(v: number, digits: number): string {
  for (let d = 0; d <= 6 && Math.abs(v) * 10 ** d < 10 ** TYPED; d++) {
    const r = round(v, d);
    if (Math.abs(r - v) <= 1e-12 * Math.max(1, Math.abs(v))) return written(r);
  }
  return written(round(v, digits));
}
const round = (v: number, digits: number) => Math.round(v * 10 ** digits) / 10 ** digits + 0; // no −0
const written = (v: number) => String(v).replace('.', decimalSeparator());

/** Signed: +2.5 / −2.5 (true minus sign). */
export function sfmt(v: number, digits = 1): string {
  return (v >= 0 ? '+' : '−') + fmt(Math.abs(v), digits);
}

/**
 * Parses a typed number, written the way the app shows it: grouping spaces ("5 858"), the language's
 * grouping and decimal marks ("5,858" is five thousand in English, "5,858" is 5.858 in Russian), a
 * decimal point or comma otherwise, and an optional "mm" / "мм". Anything else is null, never a guess.
 */
export function parseNum(text: string, decimal: string = decimalSeparator()): number | null {
  let s = text
    .replace(/[\s\u00a0\u202f'’]/g, '')
    .replace(/[−–]/g, '-')
    .replace(/(mm|мм)$/i, '');
  const groups = decimal === '.' ? /^[+-]?\d{1,3}(,\d{3})+(\.\d*)?$/ : /^[+-]?\d{1,3}(\.\d{3}){2,}(,\d*)?$/;
  if (groups.test(s)) s = s.replaceAll(decimal === '.' ? ',' : '.', '');
  s = s.replace(',', '.');
  return /^[+-]?(\d+\.?\d*|\.\d+)$/.test(s) ? Number(s) : null;
}

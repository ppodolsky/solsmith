import { pairKey, type Pair } from '@buildkit/survey';
import type { Pile } from './design';

/**
 * One tape measurement between two piles. The tape is often hooked on a point behind a pile
 * (a peg, a rebar), which adds a fixed length to every reading from that pile — the correction
 * at that end. Either end can have one; both default to none (0).
 */
export interface Measurement {
  readonly id: string;
  readonly a: string;
  readonly b: string;
  /** Tape reading, mm; null while not measured yet. */
  readonly reading: number | null;
  /** Fixed extra length at end `a`, mm (null = none). */
  readonly correctionA: number | null;
  /** Fixed extra length at end `b`, mm (null = none). */
  readonly correctionB: number | null;
  /** Reading before one of its piles was moved — kept to show while it waits to be re-measured. */
  readonly previous?: number | null;
}

/** True while a measurement waits to be re-measured after one of its piles was moved. */
export const awaitsRemeasure = (m: Measurement): boolean => m.reading == null && m.previous != null;

/** Distance between the two nails: reading minus both end corrections. */
export function correctedLength(m: Measurement): number | null {
  return m.reading == null ? null : m.reading - (m.correctionA ?? 0) - (m.correctionB ?? 0);
}

/** A new, unread measurement. */
export const emptyMeasurement = (id: string, a: string, b: string): Measurement => ({
  id,
  a,
  b,
  reading: null,
  correctionA: null,
  correctionB: null,
});

/** Piles whose Y differs by no more than this belong to one row, mm. */
const ROW_TOLERANCE = 200;

/** The field's rows (along X), bottom first, each from left to right. */
export function rowsOf(piles: readonly Pile[]): Pile[][] {
  const rows: { y: number; piles: Pile[] }[] = [];
  for (const p of [...piles].sort((a, b) => a.y - b.y)) {
    const row = rows.at(-1);
    if (row && p.y - row.y <= ROW_TOLERANCE) row.piles.push(p);
    else rows.push({ y: p.y, piles: [p] });
  }
  return rows.map((r) => r.piles.sort((a, b) => a.x - b.x));
}

/**
 * Recommended measuring order for a field of rows: chains along the rows, full row lengths, then
 * between neighbouring rows the long diagonals (checks), cross ties and both diagonals of every bay.
 */
export function recommendedPairs(piles: readonly Pile[]): Pair[] {
  const rows = rowsOf(piles);
  const pairs: Pair[] = [];
  const seen = new Set<string>();
  const add = (p?: Pile, q?: Pile) => {
    if (!p || !q || p === q || seen.has(pairKey(p.id, q.id))) return;
    seen.add(pairKey(p.id, q.id));
    pairs.push({ a: p.id, b: q.id });
  };
  const neighbours = rows.slice(1).map((top, i) => [rows[i]!, top] as const);
  for (const r of rows) for (let i = 0; i + 1 < r.length; i++) add(r[i], r[i + 1]);
  for (const r of rows) add(r[0], r.at(-1));
  for (const [bot, top] of neighbours)
    if (Math.max(bot.length, top.length) > 2) {
      add(bot[0], top.at(-1));
      add(bot.at(-1), top[0]);
    }
  // rows of different lengths are tied by position, not by count
  const across = (p: Pile, i: number, bot: readonly Pile[], top: readonly Pile[]): number =>
    bot.length === top.length ? i : top.reduce((best, q, j) => (Math.abs(q.x - p.x) < Math.abs(top[best]!.x - p.x) ? j : best), 0);
  for (const [bot, top] of neighbours) {
    bot.forEach((p, i) => add(p, top[across(p, i, bot, top)]));
    if (bot.length !== top.length) top.forEach((q, j) => add(bot[across(q, j, top, bot)], q));
    for (let i = 0; i + 1 < bot.length; i++) {
      add(bot[i], top[across(bot[i + 1]!, i + 1, bot, top)]);
      add(bot[i + 1], top[across(bot[i]!, i, bot, top)]);
    }
  }
  return pairs;
}

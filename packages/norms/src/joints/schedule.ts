import { IRC, NBC9, SP31 } from '../library';
import type { CodeId, Ref } from '../types';

/** A joint of a timber frame that codes for houses have a line about in their nailing tables. */
export type NailedPlace = 'joist' | 'rim' | 'plies' | 'stud' | 'studSlanted' | 'studs' | 'plates' | 'sole' | 'header' | 'ridge' | 'rafter';

/** Nails of a joint, mm: `count` in each, or one `every` so much along it. */
export interface Nailing {
  readonly d: number;
  readonly length: number;
  readonly count?: number;
  readonly every?: number;
  readonly ref: Ref;
}

/** Nails of GOST 4028 by length; the code says only how long they are. */
const GOST_NAILS: Readonly<Record<number, number>> = { 50: 2.5, 60: 2.5, 80: 3, 100: 4 };
const inRows = (n: number) => (n > 100 ? { every: n } : { count: n });

/** What the code for houses says about a joint. Europe leaves it to a calculation, so there it is what Canada says. */
export function nailsFor(code: CodeId, place: NailedPlace): Nailing {
  if (code === 'us') {
    const { clause, value } = IRC[place];
    return { d: value[1], length: value[0], ...inRows(value[2]), ref: { doc: 'irc', clause } };
  }
  const [book, doc] = code === 'ru' ? ([SP31, 'sp31'] as const) : ([NBC9, 'nbc9'] as const);
  const { clause, value } = book[place];
  const [length, n] = value;
  const d = code === 'ru' ? GOST_NAILS[length]! : NBC9.diameter.value.findLast(([l]) => l <= length)![1];
  return { d, length, ...inRows(n), ref: { doc, clause } };
}

/** Nails of roof and wall sheets, mm, and how many go into a board on each support. */
export function sheetNails(code: CodeId): { d: number; length: number; edges: number; middle: number; ref: Ref } {
  if (code === 'us') {
    const { nail, d, edges, middle } = IRC.sheet.value;
    return { d, length: nail, edges, middle, ref: { doc: 'irc', clause: IRC.sheet.clause } };
  }
  const [{ clause, value }, doc] = code === 'ru' ? ([SP31.sheet, 'sp31'] as const) : ([NBC9.sheet, 'nbc9'] as const);
  return {
    d: code === 'ru' ? GOST_NAILS[value.nail]! : 2.9,
    length: value.nail,
    edges: value.edges,
    middle: value.middle,
    ref: { doc, clause },
  };
}
export function boardNails(code: CodeId, width: number): { count: number; ref: Ref } {
  const [{ clause, value }, doc] =
    code === 'us' ? ([IRC.board, 'irc'] as const) : code === 'ru' ? ([SP31.board, 'sp31'] as const) : ([NBC9.board, 'nbc9'] as const);
  return { count: width > value.wide ? value.wideCount : value.count, ref: { doc, clause } };
}

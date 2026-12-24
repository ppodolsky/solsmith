import { AS_IS, flippedSlants, type Slants, type Flip } from '../sawing/flips';

/** One piece to be cut; `id` ties it back to the drawing. */
export interface Piece {
  readonly id: string;
  /** From tip to tip. */
  readonly length: number;
  /** Of its ends, when they are not square. */
  readonly slants?: Slants;
}

/** One stick to buy and the pieces cut from it, in their order along it. */
export interface Bin {
  readonly stock: number;
  readonly pieces: readonly Piece[];
  /** Pieces plus a saw cut between neighbours; slanted ends lie into each other. */
  readonly used: number;
  /** How each piece is flipped, when any of them has a slanted end. */
  readonly flips?: readonly Flip[];
}

export interface Packing {
  readonly bins: readonly Bin[];
  /** Pieces longer than any stock length: they have to be joined or ordered specially. */
  readonly oversize: readonly Piece[];
}

const EPS = 1e-6;
const usedBy = (sum: number, n: number, kerf: number) => sum + Math.max(0, n - 1) * kerf;

/** What is sawn: how high the stick is, and how it may be flipped. */
export interface Stick {
  readonly high: number;
  readonly flips: readonly Flip[];
  /** Taken off a crooked end before anything is measured, mm. */
  readonly trim?: number;
}

/**
 * Cutting stock: which lengths to buy and what to cut from each. Pieces fit when their sum plus a
 * kerf between neighbours is within the stock length. Several heuristics are tried (best fit
 * decreasing for each longest stock length allowed, and filling one stick at a time as tightly as
 * possible) and the one that buys the least length wins, then the one with the fewest sticks. The
 * problem is NP-hard: the answer is good, not provably the best. Slanted ends of neighbours share a
 * cut where they can; without that the same ways are tried first, so it never buys more.
 */
export function packStock(pieces: readonly Piece[], stock: readonly number[], kerf: number, stick?: Stick): Packing {
  if (stick?.trim) return packTrimmed(pieces, stock, kerf, { ...stick, trim: stick.trim });
  const sizes = [...new Set(stock)].filter((s) => s > 0).sort((a, b) => a - b);
  const longest = sizes.at(-1) ?? 0;
  const oversize = pieces.filter((p) => p.length > longest + EPS);
  const fit = pieces.filter((p) => p.length <= longest + EPS).sort((a, b) => b.length - a.length || (a.id < b.id ? -1 : 1));
  if (!fit.length) return { bins: [], oversize };

  const candidates: Bin[][] = [];
  for (const cap of sizes) if (cap + EPS >= fit[0]!.length) candidates.push(bestFit(fit, cap, sizes, kerf));
  candidates.push(fillOneByOne(fit, sizes, kerf));
  if (stick && fit.some(isSlanted)) candidates.splice(0, Infinity, ...nested(fit, sizes, kerf, stick, candidates));
  const cost = (bins: Bin[]) => bins.reduce((s, b) => s + b.stock, 0);
  candidates.sort((a, b) => cost(a) - cost(b) || a.length - b.length);
  return { bins: candidates[0]!.sort((a, b) => b.stock - a.stock || b.used - a.used), oversize };
}

/** The same with a crooked end taken off every stick; a piece as long as its stick is left as it comes. */
function packTrimmed(pieces: readonly Piece[], stock: readonly number[], kerf: number, stick: Stick & { readonly trim: number }): Packing {
  const { trim, ...rest } = stick;
  const usable = stock.map((s) => s - trim);
  const itsStick = (p: Piece) => stock.find((s) => p.length <= s + EPS && p.length > s - trim + EPS);
  const { bins, oversize } = packStock(pieces.filter((p) => !itsStick(p)), usable, kerf, rest); // prettier-ignore
  const whole = pieces.flatMap((p): Bin[] => {
    const own = itsStick(p);
    return own ? [{ stock: own, pieces: [p], used: p.length }] : [];
  });
  return { bins: [...whole, ...bins.map((b) => ({ ...b, stock: b.stock + trim }))], oversize };
}

const shrink = (pieces: Piece[], sizes: readonly number[], kerf: number): Bin => {
  const used = usedBy(
    pieces.reduce((s, p) => s + p.length, 0),
    pieces.length,
    kerf,
  );
  return { stock: sizes.find((s) => s + EPS >= used)!, pieces, used };
};

/** Best fit decreasing into sticks of `cap`, each then swapped for the shortest stock that holds it. */
function bestFit(pieces: readonly Piece[], cap: number, sizes: readonly number[], kerf: number): Bin[] {
  const open: { pieces: Piece[]; used: number }[] = [];
  for (const p of pieces) {
    let best: (typeof open)[number] | null = null;
    for (const b of open) if (b.used + kerf + p.length <= cap + EPS && (!best || b.used > best.used)) best = b;
    if (best) {
      best.pieces.push(p);
      best.used += kerf + p.length;
    } else open.push({ pieces: [p], used: p.length });
  }
  return open.map((b) => shrink(b.pieces, sizes, kerf));
}

/** Takes the longest piece left, then the set of others that leaves the least offcut over all stock lengths. */
function fillOneByOne(pieces: readonly Piece[], sizes: readonly number[], kerf: number): Bin[] {
  // equal lengths are interchangeable: search over counts, not pieces
  const left = new Map<number, Piece[]>();
  for (const p of pieces) {
    const key = Math.round(p.length * 1000) / 1000;
    left.set(key, [...(left.get(key) ?? []), p]);
  }
  const lengths = [...left.keys()].sort((a, b) => b - a);
  const bins: Bin[] = [];
  for (let remaining = pieces.length; remaining > 0;) {
    const first = lengths.find((l) => left.get(l)!.length > 0)!;
    let best: { take: number[]; waste: number; stock: number } | null = null;
    for (const stock of sizes) {
      if (stock + EPS < first) continue;
      const r = fill(stock - first, lengths, (l) => left.get(l)!.length - (l === first ? 1 : 0), kerf);
      const waste = r.rest / stock;
      if (!best || waste < best.waste - 1e-9) best = { take: r.take, waste, stock };
    }
    const taken = [first, ...best!.take].map((l) => left.get(l)!.shift()!);
    remaining -= taken.length;
    bins.push(shrink(taken, sizes, kerf));
  }
  return bins;
}

const MAX_STEPS = 4000;

/** The lengths that fill `room` most tightly (each costs a kerf too); a bounded depth-first search. */
function fill(room: number, lengths: readonly number[], count: (l: number) => number, kerf: number): { take: number[]; rest: number } {
  let best: { take: number[]; rest: number } = { take: [], rest: room };
  let steps = 0;
  const take: number[] = [];
  const go = (i: number, rest: number) => {
    if (rest < best.rest - EPS) best = { take: [...take], rest };
    if (i >= lengths.length || best.rest < 1 || ++steps > MAX_STEPS) return;
    const l = lengths[i]!;
    const max = Math.min(count(l), Math.floor((rest + EPS) / (l + kerf)));
    for (let n = max; n >= 0; n--) {
      for (let k = 0; k < n; k++) take.push(l);
      go(i + 1, rest - n * (l + kerf));
      take.length -= n;
    }
  };
  go(0, room);
  return best;
}

const isSlanted = ({ slants }: Piece): boolean => !!slants && (slants[0] !== 0 || slants[1] !== 0);
const SQUARE: Slants = [0, 0];
/** How much wider a cut is along the stick than across the blade. */
const along = (slant: number) => Math.hypot(1, slant);

/**
 * From the last tip of a piece to the first one of the next, mm: below nothing when they lie into each
 * other. Ends of the same slant share a cut. Others have two, and `isAnyOrder` leaves room to saw
 * either first; else the squarer one has to be.
 */
export function tipToTip(end: number, start: number, kerf: number, high: number, isAnyOrder: boolean): number {
  const overlap = end * start > 0 ? high * Math.min(Math.abs(end), Math.abs(start)) : 0;
  return kerf * (isAnyOrder ? Math.max : Math.min)(along(end), along(start)) - overlap;
}

/** Pieces in an order and flipped so that their ends fit each other, from the squarest end on; what fits best comes next. */
export function layOut(
  pieces: readonly Piece[],
  kerf: number,
  { high, flips }: Stick,
): Pick<Bin, 'pieces' | 'used'> & { readonly flips: readonly Flip[] } {
  const left = [...pieces];
  const [order, flipped]: [Piece[], Flip[]] = [[], []];
  let [used, end] = [0, 0];
  while (left.length) {
    let best: { at: number; flip: Flip; gap: number; end: number } | null = null;
    for (const [at, p] of left.entries()) {
      const same = left[at - 1];
      if (same?.length === p.length && isAlike(same, p)) continue;
      for (const flip of isSlanted(p) ? flips : [AS_IS]) {
        const [a, b] = flippedSlants(p.slants ?? SQUARE, flip);
        const gap = order.length ? tipToTip(end, a, kerf, high, false) : Math.abs(a);
        if (!best || gap < best.gap - EPS) best = { at, flip, gap, end: b };
      }
    }
    const next = best!;
    const [p] = left.splice(next.at, 1);
    used += p!.length + (order.length ? next.gap : 0);
    order.push(p!);
    flipped.push(next.flip);
    end = next.end;
  }
  return { pieces: order, flips: flipped, used };
}
const isAlike = (p: Piece, q: Piece): boolean => {
  const [a, b] = [p.slants ?? SQUARE, q.slants ?? SQUARE];
  return a[0] === b[0] && a[1] === b[1];
};

/** The given ways to cut with their pieces laid close, and two more that count on that from the start. */
function nested(fit: readonly Piece[], sizes: readonly number[], kerf: number, stick: Stick, plain: readonly (readonly Bin[])[]): Bin[][] {
  const longest = sizes.at(-1)!;
  const known = new Map<string, ReturnType<typeof layOut>>();
  const nameOf = (p: Piece) => `${p.length} ${(p.slants ?? SQUARE).join(' ')}`;
  const names = new Map(fit.map((p) => [p, nameOf(p)]));
  /** How long some pieces are together; the same for the same shapes. */
  const usedOf = (pieces: readonly Piece[]): number => {
    const key = pieces.map((p) => names.get(p)!).sort().join('|'); // prettier-ignore
    const old = known.get(key) ?? layOut(pieces, kerf, stick);
    known.set(key, old);
    return old.used;
  };
  const close = (pieces: readonly Piece[]): Bin => {
    const { flips, ...laid } = layOut(pieces, kerf, stick);
    return { stock: sizes.find((s) => s + EPS >= laid.used) ?? longest, ...laid, flips };
  };
  /** Where a stick cannot be flipped as it would have to be, what is too much goes on another one. */
  const settled = (pieces: readonly Piece[]): Bin[] => {
    const [keep, rest] = [[...pieces], [] as Piece[]];
    while (keep.length > 1 && usedOf(keep) > longest + EPS) rest.push(keep.pop()!);
    return [close(keep), ...(rest.length ? settled(rest) : [])];
  };
  const lean = ({ slants: [a, b] = SQUARE }: Piece) => stick.high * (Math.abs(a) + Math.abs(b));

  const byBestFit = (cap: number): Bin[] => {
    const open: { pieces: Piece[]; used: number }[] = [];
    for (const p of fit) {
      let best: { bin: (typeof open)[number]; used: number; rest: number } | null = null;
      for (const bin of open) {
        if (bin.used + p.length - lean(p) > cap + EPS) continue;
        const used = usedOf([...bin.pieces, p]);
        // the room that is left, less what is won by lying close
        const rest = cap - used;
        if (rest > -EPS && (!best || rest < best.rest - EPS)) best = { bin, used, rest };
      }
      if (best) {
        best.bin.pieces.push(p);
        best.bin.used = best.used;
      } else open.push({ pieces: [p], used: p.length });
    }
    return open.map((b) => close(b.pieces));
  };
  const oneByOne = (): Bin[] => {
    const left = [...fit];
    const bins: Bin[] = [];
    // as long as a piece is in a row of its like
    const inRow = (p: Piece) => p.length - lean(p) / 2 + (kerf * (along(p.slants?.[0] ?? 0) + along(p.slants?.[1] ?? 0) - 2)) / 2;
    while (left.length) {
      const [first, ...others] = left as [Piece, ...Piece[]];
      const byLength = new Map<number, Piece[]>();
      for (const p of others) byLength.set(inRow(p), [...(byLength.get(inRow(p)) ?? []), p]);
      const lengths = [...byLength.keys()].sort((a, b) => b - a);
      let best: { pieces: Piece[]; waste: number } | null = null;
      for (const stock of sizes) {
        if (stock + EPS < first.length) continue;
        const { take } = fill(stock - inRow(first) - lean(first) / 2, lengths, (l) => byLength.get(l)!.length, kerf);
        const used = new Map<number, number>();
        const pieces = [first, ...take.map((l) => byLength.get(l)![used.set(l, (used.get(l) ?? -1) + 1).get(l)!]!)];
        while (pieces.length > 1 && usedOf(pieces) > stock + EPS) pieces.pop();
        const waste = 1 - pieces.reduce((s, p) => s + p.length - lean(p) / 2, 0) / stock;
        if (!best || waste < best.waste - 1e-9) best = { pieces, waste };
      }
      const taken = new Set(best!.pieces);
      left.splice(0, Infinity, ...left.filter((p) => !taken.has(p)));
      bins.push(close(best!.pieces));
    }
    return bins;
  };
  return [
    ...plain.map((bins) => bins.flatMap((b) => settled(b.pieces))),
    ...sizes.filter((cap) => cap + EPS >= fit[0]!.length).map(byBestFit),
    oneByOne(),
  ];
}

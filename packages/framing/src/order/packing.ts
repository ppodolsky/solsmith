/** One piece to be cut; `id` ties it back to the drawing. */
export interface Piece {
  readonly id: string;
  readonly length: number;
}

/** One stick to buy and the pieces cut from it. */
export interface Bin {
  readonly stock: number;
  readonly pieces: readonly Piece[];
  /** Pieces plus a saw cut between neighbours. */
  readonly used: number;
}

export interface Packing {
  readonly bins: readonly Bin[];
  /** Pieces longer than any stock length: they have to be joined or ordered specially. */
  readonly oversize: readonly Piece[];
}

const EPS = 1e-6;
const usedBy = (sum: number, n: number, kerf: number) => sum + Math.max(0, n - 1) * kerf;

/**
 * Cutting stock: which lengths to buy and what to cut from each. Pieces fit when their sum plus a
 * kerf between neighbours is within the stock length. Several heuristics are tried (best fit
 * decreasing for each longest stock length allowed, and filling one stick at a time as tightly as
 * possible) and the one that buys the least length wins, then the one with the fewest sticks. The
 * problem is NP-hard: the answer is good, not provably the best.
 */
export function packStock(pieces: readonly Piece[], stock: readonly number[], kerf: number): Packing {
  const sizes = [...new Set(stock)].filter((s) => s > 0).sort((a, b) => a - b);
  const longest = sizes.at(-1) ?? 0;
  const oversize = pieces.filter((p) => p.length > longest + EPS);
  const fit = pieces.filter((p) => p.length <= longest + EPS).sort((a, b) => b.length - a.length || (a.id < b.id ? -1 : 1));
  if (!fit.length) return { bins: [], oversize };

  const candidates: Bin[][] = [];
  for (const cap of sizes) if (cap + EPS >= fit[0]!.length) candidates.push(bestFit(fit, cap, sizes, kerf));
  candidates.push(fillOneByOne(fit, sizes, kerf));
  const cost = (bins: Bin[]) => bins.reduce((s, b) => s + b.stock, 0);
  candidates.sort((a, b) => cost(a) - cost(b) || a.length - b.length);
  return { bins: candidates[0]!.sort((a, b) => b.stock - a.stock || b.used - a.used), oversize };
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

import { awayFrom, levelsUnder, type Extent, type Ground, type Pad } from './land';

/** m³ of soil as it lies, before it is loosened; the ground it takes, banks and all, m². */
export interface Earthwork {
  readonly cut: number;
  readonly fill: number;
  readonly area: number;
}

const CELLS = 80; // along the longer side of the place
const WIDER = 1.12; // each cell past its edge than the one before it

/** Lines of a grid along one axis: even across the place, then further and further apart to both sides. */
function lines(from: number, to: number, cell: number, low: number, high: number): number[] {
  const n = Math.max(1, Math.round((to - from) / cell));
  const inside = Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);
  const past = (start: number, end: number): number[] => {
    const out: number[] = [];
    const way = Math.sign(end - start);
    for (let [at, step] = [start, cell]; way * (end - at) > 1e-6; step *= WIDER) {
      at = way > 0 ? Math.min(end, at + step) : Math.max(end, at - step);
      out.push(at);
    }
    return out;
  };
  return [...(low < from ? past(from, low).reverse() : []), ...inside, ...(high > to ? past(to, high) : [])];
}

/** What has to be dug out and filled up for a level place on the ground; its banks end where the survey does. */
export function earthwork(ground: Ground, pad: Pad, land: Extent): Earthwork {
  const { min, max, level, bank } = pad;
  const [w, h] = [max.x - min.x, max.y - min.y];
  if (!(w > 0 && h > 0)) return { cut: 0, fill: 0, area: 0 };
  // no bank goes past where it meets the highest or the lowest ground there is
  const reach = bank * Math.max(land.highest - level, level - land.lowest, 0);
  const along = (k: 'x' | 'y') =>
    lines(
      min[k],
      max[k],
      Math.max(50, Math.max(w, h) / CELLS),
      Math.max(land.min[k], min[k] - reach),
      Math.min(land.max[k], max[k] + reach),
    );
  const [xs, ys] = [along('x'), along('y')];
  let [cut, fill, banks] = [0, 0, 0];
  for (let i = 0; i + 1 < xs.length; i++)
    for (let j = 0; j + 1 < ys.length; j++) {
      const at = { x: (xs[i]! + xs[i + 1]!) / 2, y: (ys[j]! + ys[j + 1]!) / 2 };
      const m2 = ((xs[i + 1]! - xs[i]!) * (ys[j + 1]! - ys[j]!)) / 1e6;
      const out = awayFrom(pad, at);
      const off = ground(at.x, at.y) - level;
      const left = Math.abs(off) - (out > 0 ? out / bank : 0);
      if (left <= 0) continue;
      if (off > 0) cut += left * m2;
      else fill += left * m2;
      if (out > 0) banks += m2;
    }
  return { cut: cut / 1000, fill: fill / 1000, area: (w * h) / 1e6 + banks };
}

/** The level at which what is dug out fills what is low, so nothing is carted in or away. */
export function balancedLevel(ground: Ground, pad: Omit<Pad, 'level'>, land: Extent): number {
  let { lowest: low, highest: high } = levelsUnder(ground, pad);
  for (let i = 0; i < 14 && high - low > 1; i++) {
    const level = (low + high) / 2;
    const { cut, fill } = earthwork(ground, { ...pad, level }, land);
    if (cut > fill) low = level;
    else high = level;
  }
  return Math.round((low + high) / 2);
}

import type { Ground } from './land';

/** A level place to be made: its sides along X and Y, mm. */
export interface Pad {
  readonly min: { readonly x: number; readonly y: number };
  readonly max: { readonly x: number; readonly y: number };
  readonly level: number;
  /** Its banks go out so far for every metre up or down. */
  readonly bank: number;
}
/** m³ of soil as it lies, before it is loosened; the ground it takes, banks and all, m². */
export interface Earthwork {
  readonly cut: number;
  readonly fill: number;
  readonly area: number;
}

const CELLS = 80; // along the longer side

/** What has to be dug out and filled up for a level place on the ground. */
export function earthwork(ground: Ground, pad: Pad): Earthwork {
  const [w, h] = [pad.max.x - pad.min.x, pad.max.y - pad.min.y];
  if (!(w > 0 && h > 0)) return { cut: 0, fill: 0, area: 0 };
  const cell = Math.max(50, Math.max(w, h) / CELLS);
  const [nx, ny] = [Math.max(1, Math.round(w / cell)), Math.max(1, Math.round(h / cell))];
  const [dx, dy] = [w / nx, h / ny];
  let [cut, fill, count] = [0, 0, 0];
  /** Adds the ring of cells `k` away from the place; the place itself is ring 0. Tells whether a bank reaches it. */
  const add = (i: number, j: number): boolean => {
    const [x, y] = [pad.min.x + (i + 0.5) * dx, pad.min.y + (j + 0.5) * dy];
    const out = Math.hypot(Math.max(pad.min.x - x, 0, x - pad.max.x), Math.max(pad.min.y - y, 0, y - pad.max.y));
    const off = ground(x, y) - pad.level;
    const left = Math.abs(off) - (pad.bank > 0 ? out / pad.bank : out > 0 ? Infinity : 0);
    if (left <= 0) return false;
    if (off > 0) cut += left;
    else fill += left;
    count++;
    return true;
  };
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) add(i, j);
  const inside = nx * ny;
  const own = count;
  for (let k = 1; k <= 20 * CELLS; k++) {
    let any = false;
    for (let i = -k; i < nx + k; i++) for (const j of [-k, ny + k - 1]) any = add(i, j) || any;
    for (let j = -k + 1; j < ny + k - 1; j++) for (const i of [-k, nx + k - 1]) any = add(i, j) || any;
    if (!any) break;
  }
  const m2 = (dx * dy) / 1e6;
  return { cut: (cut * m2) / 1000, fill: (fill * m2) / 1000, area: (inside + count - own) * m2 };
}

/** The level at which what is dug out fills what is low, so nothing is carted in or away. */
export function balancedLevel(ground: Ground, pad: Omit<Pad, 'level'>): number {
  const [x, y] = [
    [pad.min.x, pad.max.x],
    [pad.min.y, pad.max.y],
  ] as const;
  const levels = Array.from({ length: 81 }, (_, k) =>
    ground(x[0]! + ((x[1]! - x[0]!) * (k % 9)) / 8, y[0]! + ((y[1]! - y[0]!) * Math.floor(k / 9)) / 8),
  );
  let [low, high] = [Math.min(...levels), Math.max(...levels)];
  for (let i = 0; i < 14 && high - low > 1; i++) {
    const level = (low + high) / 2;
    const { cut, fill } = earthwork(ground, { ...pad, level });
    if (cut > fill) low = level;
    else high = level;
  }
  return Math.round((low + high) / 2);
}

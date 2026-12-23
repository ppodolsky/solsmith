import { VAPOUR } from '../matter/heat';
import { resistance, resistanceOf, type Layer, type Skin } from './wall';

/** Vapour in layers, by Glaser as ISO 13788 has it: °C, Pa, kg/m². */

/** The most vapour air can hold, Pa. */
export function saturation(t: number): number {
  const { base, water, ice } = VAPOUR.saturation.value;
  const [a, b] = t >= 0 ? water : ice;
  return base * Math.exp((a * t) / (b + t));
}
/** The temperature at which so much vapour starts to condense. */
export function dewPoint(pressure: number): number {
  const { base, water, ice } = VAPOUR.saturation.value;
  const [a, b] = pressure >= base ? water : ice;
  const x = Math.log(Math.max(pressure, 1e-3) / base);
  return (b * x) / (a - x);
}

/** Air on both sides for a month. */
export interface Climate {
  readonly inside: { readonly t: number; readonly pressure: number };
  readonly outside: { readonly t: number; readonly pressure: number };
}

interface Node {
  /** m of air from the room. */
  readonly s: number;
  /** Resistance from the room, its surface included. */
  readonly r: number;
  /** Which layer it is in, and whether it lies between two. */
  readonly layer: number;
}

/** Resistance of the slices a layer is cut into, so that the curve of what air can hold is followed. */
const SLICE = 0.25;

function nodesOf(layers: readonly Layer[], skin: Skin): Node[] {
  let [s, r] = [0, skin.inside];
  const nodes: Node[] = [{ s, r, layer: 0 }];
  layers.forEach((l, layer) => {
    const own = resistanceOf(l);
    const sd = Math.max(l.sd, VAPOUR.least.value);
    const n = Math.max(1, Math.ceil(own / SLICE));
    for (let i = 1; i <= n; i++) nodes.push({ s: s + (sd * i) / n, r: r + (own * i) / n, layer });
    s += sd;
    r += own;
  });
  return nodes;
}

export interface Damp {
  /** Water that gathers where it gathers most, by the end of the worst month, kg/m². */
  readonly most: number;
  /** After how many mm from the room that is, and which layer lies on the warm side of it. */
  readonly at: number;
  readonly layer: number;
  /** What is still there after a whole year. */
  readonly left: number;
  /** Months with water in it, 0 for the first given. */
  readonly months: readonly number[];
}

const MONTH = 365.25 * 2 * 3600; // s

/** Runs a year of months through the layers, from the first one in which water appears; null for none. */
export function dampness(layers: readonly Layer[], skin: Skin, year: readonly Climate[]): Damp | null {
  const nodes = nodesOf(layers, skin);
  const whole = resistance(layers.map(({ thickness, lambda, sd }) => ({ thickness, lambda, sd })), skin).total; // prettier-ignore
  /** What a month brings to every node, or takes from the wet ones. */
  const step = (c: Climate, water: readonly number[]): number[] => {
    const sat = nodes.map((n) => saturation(c.inside.t - ((c.inside.t - c.outside.t) * n.r) / whole));
    const last = nodes.length - 1;
    const limit = (i: number) => (i === 0 ? c.inside.pressure : i === last ? c.outside.pressure : sat[i]!);
    const isFixed = (i: number) => i === 0 || i === last || water[i]! > 0;
    // vapour takes the highest course under what the air can hold that nowhere bends downwards: a taut string
    const held: number[] = [];
    for (let i = 0; i <= last; i++) {
      while (held.length > 1) {
        const [a, b] = [held.at(-2)!, held.at(-1)!];
        if (isFixed(b)) break;
        const run = nodes[i]!.s - nodes[a]!.s;
        const line = limit(a) + ((limit(i) - limit(a)) * (nodes[b]!.s - nodes[a]!.s)) / run;
        if (limit(b) >= line - 1e-9) held.pop();
        else break;
      }
      held.push(i);
    }
    const gain = nodes.map(() => 0);
    const flow = (a: number, b: number) => (VAPOUR.air.value * (limit(a) - limit(b))) / (nodes[b]!.s - nodes[a]!.s);
    for (let k = 1; k < held.length - 1; k++) gain[held[k]!] = (flow(held[k - 1]!, held[k]!) - flow(held[k]!, held[k + 1]!)) * MONTH;
    return gain;
  };
  const dry = nodes.map(() => 0);
  const wets = year.map((c) => step(c, dry).some((g) => g > 1e-6));
  if (!wets.some(Boolean)) return null;
  const before = (m: number) => (m + year.length - 1) % year.length;
  const start = Math.max(
    0,
    wets.findIndex((w, m) => w && !wets[before(m)]),
  );

  let water = dry;
  let most = { kg: 0, node: 0 };
  const months: number[] = [];
  for (let k = 0; k < year.length; k++) {
    const m = (start + k) % year.length;
    const gain = step(year[m]!, water);
    water = water.map((w, i) => Math.max(0, w + gain[i]!));
    const top = gather(water, nodes);
    if (top.kg > most.kg) most = top;
    if (top.kg > 1e-6) months.push(m);
  }
  const node = nodes[most.node]!;
  const depth = layers.slice(0, node.layer).reduce((s, l) => s + l.thickness, 0);
  const into = layers[node.layer]!;
  const from = skin.inside + layers.slice(0, node.layer).reduce((s, l) => s + resistanceOf(l), 0);
  return {
    most: most.kg,
    at: depth + (node.r - from) * into.lambda * 1000,
    layer: node.layer,
    left: gather(water, nodes).kg,
    months,
  };
}

/** Water in one layer counts together. */
function gather(water: readonly number[], nodes: readonly Node[]): { kg: number; node: number } {
  const by = new Map<number, { kg: number; node: number; peak: number }>();
  water.forEach((w, i) => {
    const row = by.get(nodes[i]!.layer) ?? { kg: 0, node: i, peak: 0 };
    by.set(nodes[i]!.layer, { kg: row.kg + w, ...(w > row.peak ? { node: i, peak: w } : { node: row.node, peak: row.peak }) });
  });
  return [...by.values()].reduce((a, b) => (b.kg > a.kg ? b : a), { kg: 0, node: 0, peak: 0 });
}

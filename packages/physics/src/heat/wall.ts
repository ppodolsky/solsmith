import { AIR_GAP } from '../matter/heat';

/**
 * Heat through layers that lie on each other, by ISO 6946. Thickness is in mm, conductivity in
 * W/(m·K), resistance in m²·K/W; layers go from the room outwards.
 */
export interface Layer {
  readonly thickness: number;
  /** Of what fills it: for still air, see `airLambda`. */
  readonly lambda: number;
  /** How hard vapour gets through: the thickness of air that would hold it back as much, m. */
  readonly sd: number;
  /** Sticks across it. Layers whose sticks have the same `of` are crossed by the same ones. */
  readonly studs?: { readonly of: string; readonly share: number; readonly lambda: number };
}

/** Resistance of the air at the two surfaces. */
export interface Skin {
  readonly inside: number;
  readonly outside: number;
}

export const resistanceOf = (l: Pick<Layer, 'thickness' | 'lambda'>): number => l.thickness / 1000 / l.lambda;

/** Still air between two layers as if it were a solid: how it resists depends on where the heat goes. */
export function airLambda(thickness: number, heat: 'up' | 'side' | 'down'): number {
  const rows = AIR_GAP.value;
  const column = heat === 'up' ? 1 : heat === 'side' ? 2 : 3;
  const at = rows.findIndex((r) => r[0] >= thickness);
  const [b, a] = [rows[at === -1 ? rows.length - 1 : at]!, rows[Math.max(0, (at === -1 ? rows.length : at) - 1)]!];
  const part = b[0] > a[0] ? Math.min(1, (thickness - a[0]) / (b[0] - a[0])) : 1;
  const r = a[column] + (b[column] - a[column]) * part;
  return thickness / 1000 / Math.max(r, 1e-6);
}

export interface Resistance {
  /** Of the whole, surfaces and sticks included. */
  readonly total: number;
  /** Between the sticks, as if there were none. */
  readonly clear: number;
  /** Of `clear`, how much the sticks take away, 0–1. */
  readonly bridged: number;
}

/** The mean of two limits: heat that only goes straight through, and heat that spreads out in every layer. */
export function resistance(layers: readonly Layer[], skin: Skin): Resistance {
  const outer = skin.inside + skin.outside;
  const clear = outer + layers.reduce((s, l) => s + resistanceOf(l), 0);
  const sets = [...new Map(layers.flatMap((l) => (l.studs ? [[l.studs.of, l.studs.share] as const] : [])))];
  let straight = 0;
  for (let mask = 0; mask < 1 << sets.length; mask++) {
    const through = new Set(sets.flatMap(([of], i) => (mask & (1 << i) ? [of] : [])));
    const share = sets.reduce((p, [, f], i) => p * (mask & (1 << i) ? f : 1 - f), 1);
    if (!share) continue;
    const r = layers.reduce((s, l) => s + l.thickness / 1000 / (l.studs && through.has(l.studs.of) ? l.studs.lambda : l.lambda), outer);
    straight += share / r;
  }
  const spread = layers.reduce((s, l) => {
    const k = l.studs ? l.lambda * (1 - l.studs.share) + l.studs.lambda * l.studs.share : l.lambda;
    return s + l.thickness / 1000 / k;
  }, outer);
  const total = (1 / straight + spread) / 2;
  return { total, clear, bridged: 1 - total / clear };
}

/** °C at the inner surface, between the layers and at the outer surface: one more than there are layers. */
export function temperatures(layers: readonly Layer[], skin: Skin, inside: number, outside: number): number[] {
  const flow = (inside - outside) / resistance(layers.map(bare), skin).total;
  let t = inside - flow * skin.inside;
  return [t, ...layers.map((l) => (t -= flow * resistanceOf(l)))];
}
const bare = ({ thickness, lambda, sd }: Layer): Layer => ({ thickness, lambda, sd });

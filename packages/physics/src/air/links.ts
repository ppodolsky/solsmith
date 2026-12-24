import { FLOW } from '../matter/air';

/**
 * What air can go through, each as a law of its own: kg/s at a difference of pressure. Metres,
 * pascals and °C here, as in the books. Every law grows with the pressure all the way, which is what
 * lets a network of them be solved whatever it is made of.
 */

/** kg/m³ of dry air. */
export const densityOf = (t: number, pressure: number = FLOW.gas.value.sea): number => (FLOW.gas.value.perPascal * pressure) / (273.15 + t);
const viscosityOf = (t: number): number => FLOW.viscosity.value.cold + FLOW.viscosity.value.perKelvin * t;

/** Leaks: m³/s at 1 Pa, and the power of the pressure. */
export interface Crack {
  readonly kind: 'crack';
  readonly flow: number;
  readonly power?: number;
}
/** A grille, a hole, a window: `area` m², of which `share` lets air through. All of it goes one way. */
export interface Hole {
  readonly kind: 'hole';
  readonly area: number;
  readonly share?: number;
}
/** A doorway or a tall window from `at` metres up on: warm air can leave at its top as cold air comes in below. */
export interface Opening {
  readonly kind: 'opening';
  readonly width: number;
  readonly height: number;
  readonly share?: number;
}
/** A round duct with its bends and grilles, and a fan in it if there is one. */
export interface Duct {
  readonly kind: 'duct';
  /** m. */
  readonly d: number;
  readonly length: number;
  /** Sum of the loss coefficients of all that is in it. */
  readonly local: number;
  readonly fan?: FanCurve;
  /** mm. */
  readonly rough?: number;
}
/** Pa it makes against a closed duct, and m³/s it moves with nothing in the way; a parabola between. */
export interface FanCurve {
  readonly most: number;
  readonly free: number;
}
/** A fan that is set to a flow and keeps it, m³/s. */
export interface Steady {
  readonly kind: 'steady';
  readonly flow: number;
}
export type Through = Crack | Hole | Opening | Duct | Steady;

/** kg/s there and back; `slope` is how much more of the difference goes for each Pa. */
export interface Went {
  readonly there: number;
  readonly back: number;
  readonly slope: number;
}
export interface Side {
  /** °C. */
  readonly t: number;
}

const STILL = 1e-5; // Pa: below this flow grows evenly with pressure, or its slope would have no end at zero
const G = 9.80665;

/** k·Δp·(Δp² + ε²)^((n−1)/2): the power law, smooth where the flow turns round. */
function power(k: number, n: number, p: number): { m: number; slope: number } {
  const s = p * p + STILL * STILL;
  const m = k * p * s ** ((n - 1) / 2);
  return { m, slope: k * s ** ((n - 1) / 2) * (1 + ((n - 1) * p * p) / s) };
}
const one = ({ m, slope }: { m: number; slope: number }): Went => ({ there: Math.max(0, m), back: Math.max(0, -m), slope });

/** Air from a side to another at so many Pa between them at the height of the link. */
export function flowThrough(by: Through, p: number, from: Side, to: Side): Went {
  const [here, there] = [densityOf(from.t), densityOf(to.t)];
  const rho = p >= 0 ? here : there;
  switch (by.kind) {
    case 'crack':
      return one(power(by.flow * rho, by.power ?? FLOW.crack.value, p));
    case 'hole':
      return one(power((by.share ?? FLOW.door.value) * by.area * Math.sqrt(2 * rho), 0.5, p));
    case 'steady':
      return { there: Math.max(0, by.flow * here), back: Math.max(0, -by.flow * there), slope: 0 };
    case 'duct':
      return one(through(by, p, p + (by.fan?.most ?? 0) >= 0 ? from.t : to.t));
    case 'opening':
      return bothWays(by, p, here, there);
  }
}

/** ∫√ over the height of an opening, where the pressure changes evenly from its sill to its top. */
function bothWays({ width, height, share = FLOW.door.value }: Opening, p: number, here: number, there: number): Went {
  const more = G * (there - here); // Pa for each metre up
  const [low, high] = [p, p + more * height];
  if (Math.abs(high - low) < STILL) {
    const { m, slope } = power(share * width * height * Math.sqrt(2 * (p >= 0 ? here : there)), 0.5, (low + high) / 2);
    return one({ m, slope });
  }
  const area = (a: number) => Math.max(0, a) ** 1.5;
  const root = (a: number) => Math.sqrt(Math.max(0, a));
  const k = (share * width) / Math.abs(more);
  const sum = (sign: 1 | -1, rho: number) => {
    const [a, b] = [area(sign * low), area(sign * high)];
    return {
      m: ((2 * k) / 3) * Math.sqrt(2 * rho) * Math.abs(b - a),
      slope: k * Math.sqrt(2 * rho) * Math.abs(root(sign * high) - root(sign * low)),
    };
  };
  const [out, back] = [sum(1, here), sum(-1, there)];
  return { there: out.m, back: back.m, slope: out.slope + back.slope };
}

/** Darcy's friction: Haaland's formula, and 64/Re where the flow is slow and even. */
export function frictionOf(speed: number, d: number, t = 20, rough: number = FLOW.rough.value): number {
  const re = Math.max(1e-6, (densityOf(t) * Math.abs(speed) * d) / viscosityOf(t));
  const swirls = re > 100 ? (-1.8 * Math.log10((rough / 1000 / d / 3.7) ** 1.11 + 6.9 / re)) ** -2 : 0;
  return Math.max(64 / re, swirls);
}
/** Pa lost at a speed. */
const lossAt = (v: number, { d, length, local, rough }: Duct, t: number): number =>
  ((frictionOf(v, d, t, rough) * length) / d + local) * 0.5 * densityOf(t) * v * v;
const areaOf = (d: number) => (Math.PI * d * d) / 4;
const FASTEST = 200; // m/s: no pressure of a house gets air there

/** The speed at which a duct loses all the pressure there is, by halving: its loss only grows with speed. */
function through(duct: Duct, p: number, t: number): { m: number; slope: number } {
  const { fan, d } = duct;
  const area = areaOf(d);
  const push = p + (fan?.most ?? 0);
  // a fan gives less the more it moves: that is one more loss that grows with the square of the speed
  const weak = fan ? fan.most * (area / fan.free) ** 2 : 0;
  const loss = (v: number) => lossAt(v, duct, t) + weak * v * v;
  const target = Math.max(STILL, Math.abs(push));
  let [a, b] = [0, FASTEST];
  for (let i = 0; i < 60; i++) {
    const v = (a + b) / 2;
    if (loss(v) < target) a = v;
    else b = v;
  }
  const v = (a + b) / 2;
  const kg = densityOf(t) * area;
  const steep = (loss(v * 1.001) - loss(v * 0.999)) / (0.002 * v);
  if (Math.abs(push) < STILL) return { m: (kg * v * push) / STILL, slope: (kg * v) / STILL };
  return { m: Math.sign(push) * kg * v, slope: kg / steep };
}

/** Pa lost by `flow` m³/h in a round duct `d` mm wide: along `length` m, and in bends and grilles of so many coefficients together. */
export function ductDrop(flow: number, d: number, length: number, local = 0, t = 20): number {
  const v = speedIn(flow, d);
  return lossAt(v, { kind: 'duct', d: d / 1000, length, local }, t);
}
/** m/s of `flow` m³/h in a round duct `d` mm wide. */
export const speedIn = (flow: number, d: number): number => flow / 3600 / areaOf(d / 1000);
/** m³/h that go through a hole in still air at 1.2 kg/m³. */
export const m3h = (kg: number, t = 20): number => (kg / densityOf(t)) * 3600;

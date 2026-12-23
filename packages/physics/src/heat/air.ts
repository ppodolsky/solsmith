import { AIR } from '../matter/heat';

/** Air that comes in cold and goes out warm: m³/h, W, °C, Pa, mm. */

const { capacity, density } = AIR.heat.value;
const PER_HOUR = 3600;

/** W for every kelvin of difference; `back`: the share of heat a recuperator gives back. */
export const airHeat = (flow: number, back = 0): number => (capacity * density * flow * (1 - back)) / PER_HOUR;

export interface Exchanged {
  /** Of the air after the recuperator: what comes into the rooms, and what goes outside. */
  readonly supply: number;
  readonly exhaust: number;
  /** W that a heater before it has to give, so that what the exhaust leaves behind does not freeze in it. */
  readonly preheat: number;
  /** W given back. */
  readonly back: number;
}
/** What a recuperator does on a day as cold as `outside`; `ice`: under so many °C outside it would freeze up. */
export function exchange(flow: number, back: number, inside: number, outside: number, ice: number): Exchanged {
  const enters = Math.min(inside, Math.max(outside, back > 0 ? ice : -Infinity));
  const gives = back * (inside - enters);
  return { supply: enters + gives, exhaust: inside - gives, preheat: airHeat(flow) * (enters - outside), back: airHeat(flow) * gives };
}

const VAPOUR_GAS = 461.5; // J/(kg·K)
/** Pressure of vapour in rooms where people and cooking give `water` kg/h, Pa; `back`: the share of moisture given back. */
export const insideVapour = (outside: number, water: number, flow: number, inside: number, back = 0): number =>
  outside + (water * VAPOUR_GAS * (273.15 + inside)) / Math.max(1, flow * (1 - back));

/** Carbon dioxide in the rooms, ppm, when everybody is at home. */
export const carbonDioxide = (people: number, flow: number): number =>
  AIR.breath.value.outside + (people * AIR.breath.value.litres * 1000) / Math.max(1, flow);

const speedOf = (flow: number, d: number) => flow / PER_HOUR / ((Math.PI * (d / 1000) ** 2) / 4);
/** Pa lost in `length` m of a round duct and its bends and grilles. */
export function ductLoss(flow: number, d: number, length: number, local: number = AIR.duct.value.local): number {
  const v = speedOf(flow, d);
  return ((AIR.duct.value.friction * length) / (d / 1000) + local) * density * (v * v) / 2; // prettier-ignore
}
/** W a fan takes to push air against so many Pa. */
export const fanPower = (flow: number, pressure: number): number => (flow * pressure) / PER_HOUR / AIR.fan.value;

/** Height of a chimney of air makes it rise: m³/h through a duct `d` mm wide and `height` m high. */
export function stackFlow(d: number, height: number, inside: number, outside: number): number {
  if (inside <= outside || height <= 0) return 0;
  const { friction, local } = AIR.duct.value;
  const [cold, warm] = [outside, inside].map((t) => 353 / (273.15 + t)) as [number, number];
  const lift = 9.81 * height * (cold - warm);
  const m = d / 1000;
  const speed = Math.sqrt((2 * lift) / (warm * ((friction * height) / m + local)));
  return speed * ((Math.PI * m * m) / 4) * PER_HOUR;
}
/** mm across for so much air at a speed it stays quiet at. */
export const ductFor = (flow: number, speed: number): number => Math.sqrt((4 * flow) / PER_HOUR / speed / Math.PI) * 1000;

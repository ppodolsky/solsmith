import { GROUND_HEAT } from '../matter/heat';

/** Heat into the ground, by ISO 13370; metres, W/(m·K), m²·K/W. */
export interface Slab {
  /** m² inside, and m of its edge that faces the outside. */
  readonly area: number;
  readonly edge: number;
  /** How thick the walls on it are. */
  readonly wall: number;
  /** Of what lies on and under the slab, without the ground and the surfaces. */
  readonly r: number;
  /** Insulation at the edge, beyond what lies under the whole slab. */
  readonly skirt?: { readonly r: number; readonly run: number; readonly thickness: number; readonly way: 'flat' | 'down' };
}

/** W/(m²·K) of a floor that lies on the ground. */
export function slabU(s: Slab, lambda: number = GROUND_HEAT.lambda.value): number {
  const { inside, outside } = GROUND_HEAT.skin.value;
  const size = s.area / (0.5 * s.edge);
  const thick = s.wall + lambda * (inside + s.r + outside);
  const plain =
    thick < size ? ((2 * lambda) / (Math.PI * size + thick)) * Math.log((Math.PI * size) / thick + 1) : lambda / (0.457 * size + thick);
  if (!s.skirt) return plain;
  const more = Math.max(0, s.skirt.r - s.skirt.thickness / lambda) * lambda;
  const run = s.skirt.way === 'down' ? 2 * s.skirt.run : s.skirt.run;
  const psi = (-lambda / Math.PI) * (Math.log(run / thick + 1) - Math.log(run / (thick + more) + 1));
  return Math.max(0.01, plain + (2 * psi) / size);
}

/**
 * W for every kelvin that the outside swings about its mean: the ground at the edge follows the seasons, a month
 * late (ISO 13370, annex H). Boards at the edge would make it less, so this is on the high side.
 */
export function slabSwing(s: Slab, lambda: number = GROUND_HEAT.lambda.value, capacity: number = GROUND_HEAT.capacity.value): number {
  const { inside, outside } = GROUND_HEAT.skin.value;
  const thick = s.wall + lambda * (inside + s.r + outside);
  const reach = Math.sqrt((365.25 * 86_400 * lambda) / (Math.PI * capacity));
  return 0.37 * s.edge * lambda * Math.log(reach / thick + 1);
}

/**
 * °C so deep in ground nobody has touched, `days` after the coldest day at its surface. `mean` and
 * `swing`: of the air over the year, and from the mean to the coldest month.
 */
export function groundTemperature(mean: number, swing: number, depth: number, days: number, lambda: number, capacity: number): number {
  const a = (lambda / capacity) * 86_400; // m² a day
  const damp = Math.sqrt(Math.PI / (365.25 * a));
  return mean - swing * Math.exp(-depth * damp) * Math.cos((2 * Math.PI * days) / 365.25 - depth * damp);
}
/** The coldest it gets there over the year. */
export const coldestGround = (mean: number, swing: number, depth: number, lambda: number, capacity: number): number =>
  mean - swing * Math.exp(-depth * Math.sqrt(Math.PI / (365.25 * (lambda / capacity) * 86_400)));

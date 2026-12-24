import { circle, rect, type Flat } from '@buildkit/geometry';
import { vec } from '@buildkit/geometry/vec3';
import type { Part } from '../model/model';
import { block, merge, prism, type Solid } from '../model/solid';

/** What goes on ducts and ends them, drawn with outside dimensions only: usual ones, as makers differ. */
export type DuctPart =
  | 'duct-bend'
  | 'duct-tee'
  | 'duct-reducer'
  | 'valve-in'
  | 'valve-out'
  | 'wall-vent'
  | 'grille'
  | 'duct-fan'
  | 'air-unit'
  | 'air-intake'
  | 'air-exhaust'
  | 'duct-cowl';

/** Of a unit that hangs under a ceiling, mm: across its ducts, along them, and high. */
export const UNIT = { across: 700, along: 900, high: 340 } as const;
/** Of a fan in a duct: longer than it is wide by so much, and wider than the duct. */
export const FAN = { along: 260, wide: 1.6 } as const;

const seen = new Map<string, Solid>();
export function ductPart({ part, d = 125, d2, length = 200 }: Pick<Part, 'length' | 'd' | 'd2'> & { readonly part: DuctPart }): Solid {
  const key = [part, d, d2, length].join();
  const known = seen.get(key);
  if (known) return known;
  const solid = shapeOf(part, d, d2 ?? d, length);
  seen.set(key, solid);
  return solid;
}

/** Round about Y, from one depth to another. */
const drum = (r: number, y0: number, y1: number): Solid => prism(circle(r, [0, 0], 24), [], ([x, z], end) => vec(x, end ? y0 : y1, z));
/** Upright. */
const post = (r: number, z0: number, z1: number): Solid => prism(circle(r, [0, 0], 24), [], ([x, y], end) => vec(x, y, end ? z1 : z0));
const plate = (w: number, h: number, y0: number, y1: number): Solid =>
  prism(rect(-w / 2, w / 2, -h / 2, h / 2), [], ([x, z], end) => vec(x, end ? y0 : y1, z));

/** Where ducts meet: a ball looks the same from every one of them. */
function ball(r: number): Solid {
  const steps = 6;
  const ring = (k: number): Flat => [r * Math.sin((k * Math.PI) / steps), -r * Math.cos((k * Math.PI) / steps)];
  return merge(
    Array.from({ length: steps }, (_, k) => {
      const [[a, z0], [b, z1]] = [ring(k), ring(k + 1)];
      return prism(circle(1, [0, 0], 16), [], ([x, y], end) =>
        vec(x * Math.max(1, end ? b : a), y * Math.max(1, end ? b : a), end ? z1 : z0),
      );
    }),
  );
}

function shapeOf(part: DuctPart, d: number, d2: number, length: number): Solid {
  const r = d / 2;
  switch (part) {
    case 'duct-bend':
    case 'duct-tee':
    case 'duct-reducer':
      return ball(r * 1.12);
    case 'valve-in':
    case 'valve-out':
      return merge([drum(r * 1.35, 0, 8), drum(r * 0.75, 8, part === 'valve-in' ? 34 : 22)]);
    case 'wall-vent':
      return merge([drum(r * 1.3, 0, 45), drum(r, -length, 0), drum(r * 1.2, -length - 25, -length)]);
    case 'grille': {
      const slats = Math.max(2, Math.round(d2 / 40));
      const step = (d2 - 30) / slats;
      return merge([
        plate(d, d2, 0, 6),
        ...Array.from({ length: slats }, (_, i) => {
          const z = -d2 / 2 + 15 + i * step;
          return block(-d / 2 + 15, d / 2 - 15, 6, 22, z, z + step * 0.5);
        }),
      ]);
    }
    case 'duct-fan':
      return merge([drum(r * FAN.wide, -FAN.along / 4, FAN.along / 4), drum(r * 1.05, -FAN.along / 2, FAN.along / 2)]);
    case 'air-unit':
      return block(-UNIT.across / 2, UNIT.across / 2, -UNIT.along / 2, UNIT.along / 2, -UNIT.high / 2, UNIT.high / 2);
    case 'air-intake':
    case 'air-exhaust':
      return merge([drum(r * 1.3, 0, 12), block(-r, r, 12, 12 + r * 1.2, r * 0.5, r * 0.62), drum(r * 0.9, 12, 40)]);
    case 'duct-cowl':
      return merge([post(r * 1.5, r * 0.4, r * 0.55), post(r * 1.8, r * 1.5, r * 1.65), post(r * 0.35, r * 0.55, r * 1.5)]);
  }
}

import { circle, rect, type Flat } from '@buildkit/geometry';
import { vec, type Vec3 } from '@buildkit/geometry/vec3';
import type { Localized } from './materials';
import type { Part, Turn } from '../model/model';
import { merge, placed, prism, type Solid } from '../model/solid';
import { ductPart, type DuctPart } from './duct-parts';
import { feetInches, type LengthUnits } from './units';

/**
 * Hardware bought by the piece, drawn with its outside dimensions only. A part's own axes: Y points
 * away from what it is fixed to, Z up; the reference point is
 *
 * - `corner-clamp`: the middle of its back, on the face of the corner fitting;
 * - `rail-bracket`: the edge of the container's side above, level with the roof;
 * - `bolt-m12`: under the head, the shank running to −Y;
 * - what goes on ducts: where their middle lines meet, or end; valves, grilles and hoods: the middle
 *   of their back, on the wall or the ceiling they are on.
 */
export const PARTS = {
  'corner-clamp': {
    label: { en: 'Corner-fitting clamp, 4 × M12 threads', ru: 'Зажим в угловой фитинг, 4 резьбы М12' },
    mass: 2.4,
  },
  'rail-bracket': {
    label: { en: 'Top rail bracket with clamping screws', ru: 'Скоба на верхнюю балку с прижимными болтами' },
    mass: undefined,
  },
  'bolt-m12': {
    label: { en: 'Bolt M12, full thread, with washer', ru: 'Болт М12, полная резьба, с шайбой' },
    mass: undefined,
  },
  'duct-bend': { label: { en: 'Duct bend 90°', ru: 'Отвод 90°' }, mass: undefined },
  'duct-tee': { label: { en: 'Duct tee', ru: 'Тройник' }, mass: undefined },
  'duct-reducer': { label: { en: 'Duct reducer', ru: 'Переход' }, mass: undefined },
  'valve-in': { label: { en: 'Supply valve', ru: 'Клапан приточный (анемостат)' }, mass: undefined },
  'valve-out': { label: { en: 'Extract valve', ru: 'Клапан вытяжной (анемостат)' }, mass: undefined },
  'wall-vent': { label: { en: 'Wall inlet with a damper', ru: 'Приточный клапан в стену (КИВ)' }, mass: undefined },
  grille: { label: { en: 'Weatherproof grille', ru: 'Решётка вентиляционная наружная' }, mass: undefined },
  'duct-fan': { label: { en: 'Duct fan', ru: 'Вентилятор канальный' }, mass: undefined },
  'air-unit': { label: { en: 'Heat recovery unit', ru: 'Рекуператор' }, mass: undefined },
  'air-intake': { label: { en: 'Intake hood', ru: 'Решётка воздухозабора' }, mass: undefined },
  'air-exhaust': { label: { en: 'Exhaust hood', ru: 'Решётка выброса' }, mass: undefined },
  'duct-cowl': { label: { en: 'Roof cowl', ru: 'Дефлектор на крышу' }, mass: undefined },
} as const satisfies Readonly<Record<string, { label: Localized; mass: number | undefined }>>;
export type PartId = keyof typeof PARTS;
export const PART_IDS = Object.keys(PARTS) as PartId[];

/** Outer plate of the corner clamp and its four threaded holes, mm. */
export const CLAMP = { width: 131, height: 87, thickness: 20, holes: { x: 50, z: 25 } } as const;

/**
 * Rail bracket: a 50 × 6 flat bar bent to a C. The long leg lies on the roof, the web hangs beside
 * the container, the short leg reaches under the top side rail. `holes` are measured from the outer
 * bend: two on the web to bolt to, two on the long leg and one on the short leg to clamp with.
 */
export const BRACKET = {
  width: 50,
  bar: 6,
  long: 90,
  web: 117,
  short: 56,
  /** The outer face of the web stands this far from the container's side, level with the clamps. */
  out: 20,
  holes: { web: [31, 81], long: [37, 70], short: 41 },
} as const;

export const WASHER = 2.5;
/** Head of an M12 hexagon screw: across flats and height, ISO 4017. */
const HEAD = { flats: 18, height: 7.5 } as const;

/** A metric thread is sold by millimetres everywhere: "Bolt M12×60"; ducts by their Ø: "Duct tee Ø160/125". */
export function partName(
  { part, length, d, d2 }: Pick<Part, 'part' | 'length' | 'd' | 'd2'>,
  lang: keyof Localized,
  units: LengthUnits = 'mm',
): string {
  const label = PARTS[part].label[lang];
  if (!d) return length ? label.replace(/([MМ]12)/, `$1×${Math.round(length)}`) : label;
  const [a, b] = [d, d2].map((v) => (v ? (units === 'mm' ? String(Math.round(v)) : feetInches(v)) : '')) as [string, string];
  return part === 'grille' ? `${label} ${a}×${b}` : `${label} Ø${a}${b && `/${b}`}`;
}

/** `p` turned by quarter turns about the vertical through 0. */
export const quarter = (p: Vec3, turn: Turn): Vec3 => {
  switch (turn) {
    case 0:
      return p;
    case 1:
      return vec(-p.y, p.x, p.z);
    case 2:
      return vec(-p.x, -p.y, p.z);
    case 3:
      return vec(p.y, -p.x, p.z);
  }
};

export const turnBy = (turn: Turn, by: number): Turn => ((((turn + by) % 4) + 4) % 4) as Turn;

/** Longest screw through something `depth` thick that still ends inside the clamp's plate, in 10 mm steps. */
export const screwLength = (depth: number): number => Math.floor((depth + WASHER + CLAMP.thickness) / 10) * 10;

/** What is on ducts has its shape in a file of its own. */
export const isOnDucts = (id: PartId): id is DuctPart => id !== 'corner-clamp' && id !== 'rail-bracket' && id !== 'bolt-m12';

export function partSolid(p: Pick<Part, 'part' | 'at' | 'turn' | 'length' | 'd' | 'd2' | 'down'>): Solid {
  const { part, down } = p;
  const local = isOnDucts(part) ? ductPart({ ...p, part }) : part === 'corner-clamp' ? clamp() : part === 'rail-bracket' ? bracket() : bolt(p.length ?? 50); // prettier-ignore
  return placed(local, (q) => {
    const t = quarter(down ? vec(q.x, q.z, -q.y) : q, p.turn);
    return vec(t.x + p.at.x, t.y + p.at.y, t.z + p.at.z);
  });
}

/** An outline in X and Z, from one depth to another. */
const facing = (outline: readonly Flat[], holes: readonly (readonly Flat[])[], y0: number, y1: number): Solid =>
  prism(outline, holes, ([x, z], end) => vec(x, end ? y0 : y1, z));

let clampSolid: Solid | undefined;
function clamp(): Solid {
  const { width: w, height: h, thickness: t, holes } = CLAMP;
  const threads = [-1, 1].flatMap((i) => [-1, 1].map((j) => circle(5.1, [i * holes.x, j * holes.z], 12)));
  return (clampSolid ??= merge([
    facing(rect(-w / 2, w / 2, -h / 2, h / 2), [...threads, circle(9, [0, 0])], 0, t),
    facing(circle(8), [hexagon(10)], 4, t - 2), // the M16 centre screw, 10 mm key
    facing(circle(8), [], 0, 4),
  ]));
}

let bracketSolid: Solid | undefined;
function bracket(): Solid {
  const { width, bar, long, web, short, out, holes } = BRACKET;
  const x = width / 2;
  const top = bar;
  const hole = (a: number): Flat[] => circle(5.1, [0, a], 12);
  const flat = (len: number, at: readonly number[], z: number) =>
    // seen from above, from the web towards the container
    prism(
      rect(-x, x, 0, len - bar),
      at.map((a) => hole(a - bar)),
      ([a, d], end) => vec(-a, out - bar - d, end ? z + bar : z),
    );
  return (bracketSolid ??= merge([
    facing(
      rect(-x, x, top - web, top),
      holes.web.map((d) => hole(top - d)),
      out - bar,
      out,
    ),
    flat(long, holes.long, top - bar),
    flat(short, [holes.short], top - web),
    // its own clamping screws: two short ones on the roof, a long one up to the rail
    ...holes.long.map((d) => screw(out - d, top, 1, 12)),
    screw(out - holes.short, top - web, -1, 45 + bar),
  ]));
}

/** An upright M12 screw whose head is above (`up` 1) or below (−1) `z`; `depth` is how far it goes. */
function screw(y: number, z: number, up: 1 | -1, depth: number): Solid {
  const hex = hexagon(HEAD.flats).map(([a, b]): Flat => [a, b + y]);
  const upright = (o: Flat[], z0: number, z1: number) =>
    prism(o, [], ([a, b], end) => vec(a, b, end ? Math.max(z0, z1) : Math.min(z0, z1)));
  return merge([upright(hex, z, z + up * HEAD.height), upright(circle(5, [0, y], 12), z, z - up * depth)]);
}

const bolts = new Map<number, Solid>();
function bolt(length: number): Solid {
  const known = bolts.get(length);
  if (known) return known;
  const s = merge([
    facing(circle(12), [], 0, WASHER),
    facing(hexagon(HEAD.flats), [], WASHER, WASHER + HEAD.height),
    facing(circle(6, [0, 0], 12), [], WASHER - length, 0),
  ]);
  bolts.set(length, s);
  return s;
}

const hexagon = (flats: number): Flat[] =>
  Array.from({ length: 6 }, (_, i) => {
    const a = ((i + 0.5) * Math.PI) / 3;
    const r = flats / Math.sqrt(3);
    return [r * Math.cos(a), r * Math.sin(a)];
  });

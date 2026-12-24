import { vec, type Vec3 } from '@buildkit/geometry/vec3';
import { atticWant, crawlWant, facadeWant, roofGapWant, type CodeId, type GapWant, type VentWant, type Weather } from '@buildkit/norms';
import { GRILLE } from '@buildkit/physics';
import type { Space } from '../generate/space';
import type { WallVent } from '../generate/ducts';
import type { Material } from '../materials/materials';
import type { FramingModel, Part } from '../model/model';
import { groundOf } from '../model/ground';
import { posed, undone } from '../model/pose';
import type { Envelope } from '../heat/envelope';
import { pieOf } from '../heat/layers';
import { lookAt } from '../heat/stack';
import { sideAt } from './flows';

/** Closed spaces that have to be aired so as to stay dry: under the floor, in the attic, over insulation and behind cladding. */
type Find = (id: string) => Material | undefined;

/** `advice`: less than makers advise. `open`: nothing closes it. `later`: what the drawing does not show, and what to leave open when it is built. */
export type ClosedState = 'ok' | 'less' | 'advice' | 'open' | 'later';
export interface CrawlSpace {
  readonly kind: 'crawl';
  readonly state: ClosedState;
  readonly want: VentWant;
  /** m² there is. */
  readonly has: number;
  /** mm from the ground to the floor. */
  readonly height: number;
  /** Grilles that would do, of a size, and where; those that are missing when it is closed. */
  readonly grille: { readonly count: number; readonly d: number; readonly d2: number };
  readonly add: readonly WallVent[];
}
export interface AtticSpace {
  readonly kind: 'attic';
  readonly state: 'later';
  readonly want: VentWant;
  /** mm of a slot along both eaves that lets half of it in; the other half goes out at the gables or the ridge, m². */
  readonly slot: number;
  readonly high: number;
}
export interface GapSpace {
  readonly kind: 'roof' | 'facade';
  readonly state: 'ok' | 'less' | 'advice';
  readonly want: GapWant;
  /** mm, and m² for every metre across it, battens taken off. */
  readonly gap: number;
  readonly free: number;
}
export type ClosedSpace = CrawlSpace | AtticSpace | GapSpace;

/** Grilles to choose from, mm: wide and high. */
const GRILLES = [
  [350, 150],
  [500, 200],
  [600, 300],
] as const;
const M2 = 1e6;
const FEW = 4; // two on each of two sides
const MANY = 12;

/** The smallest grille of which a dozen will do, and how many of them. */
function grillesFor(want: VentWant): CrawlSpace['grille'] {
  const areaOf = ([w, h]: (typeof GRILLES)[number]) => ((w * h) / M2) * (want.isNet ? GRILLE.free.value : 1);
  const fits = GRILLES.filter((g) => areaOf(g) >= want.each - 1e-9);
  const [d, d2] = fits.find((g) => want.free / areaOf(g) <= MANY) ?? fits.at(-1)!;
  const n = Math.max(FEW, Math.ceil(want.free / areaOf([d, d2] as (typeof GRILLES)[number]) - 1e-9));
  return { count: n + (n % 2), d, d2 };
}

const OPEN = 0.5; // of the way round: with less than that closed, wind goes through by itself

export function crawlOf(
  model: Pick<FramingModel, 'items' | 'land'>,
  space: Space,
  hasJoists: boolean,
  code: CodeId,
  find: Find,
): CrawlSpace | null {
  if (!hasJoists) return null;
  const { length: L, width: W, pose } = space;
  const ground = groundOf(model);
  const middle = posed(pose, vec(L / 2, W / 2, 0));
  const level = ground(middle.x, middle.y) - pose.by.z;
  const height = space.under - level;
  if (height < 100) return null;
  const want = crawlWant(code, (L * W) / M2);
  const grille = grillesFor(want);

  // what stands round it, whoever drew it
  const corners: readonly (readonly [Vec3, Vec3, number])[] = [
    [vec(0, 0, level), vec(1, 0, 0), L],
    [vec(L, 0, level), vec(0, 1, 0), W],
    [vec(L, W, level), vec(-1, 0, 0), L],
    [vec(0, W, level), vec(0, -1, 0), W],
  ];
  const turned = (v: Vec3) => { const p = posed(pose, v); return vec(p.x - pose.by.x, p.y - pose.by.y, p.z - pose.by.z); }; // prettier-ignore
  const sides = corners.map(([at, u, run]) => {
    const out = vec(u.y, -u.x, 0);
    const seen = lookAt(model.items, { at: posed(pose, at), u: turned(u), v: vec(0, 0, 1), out: turned(out), from: [0, 0], to: [run, height], deep: [-400, 300] }, find); // prettier-ignore
    return { closed: seen ? 1 - seen.open : 0, area: (run * height) / M2 };
  });
  const back = undone(pose);
  const grilles = model.items.flatMap((i) => {
    if (i.kind !== 'part' || i.part !== 'grille') return [];
    const own = posed(back, i.at);
    const isUnder = own.z > level && own.z < space.floor && own.x > -400 && own.x < L + 400 && own.y > -400 && own.y < W + 400;
    return isUnder ? [{ part: i, side: sideAt(space, own) }] : [];
  });
  const areaOf = ({ d = 0, d2 = 0 }: Part) => ((d * d2) / M2) * (want.isNet ? GRILLE.free.value : 1);
  const whole = sides.reduce((s, x) => s + x.area, 0);
  const isOpen = sides.reduce((s, x) => s + x.closed * x.area, 0) < OPEN * whole;
  const has = sides.reduce((s, x) => s + (1 - x.closed) * x.area, 0) + grilles.reduce((s, g) => s + areaOf(g.part), 0);
  const base = { kind: 'crawl', want, height, grille, has } as const;
  if (isOpen) return { ...base, state: 'open', add: [] };
  const on = (a: string, b: string) => [a, b].every((side) => grilles.some((g) => g.side === side));
  const isAcross = on('front', 'back') || on('left', 'right') || sides.filter((x) => x.closed < OPEN).length > 1;
  if (has >= want.free * 0.995 && isAcross) return { ...base, state: 'ok', add: [] };
  const each = grille.count / 2;
  const up = level + Math.max(height / 2, Math.min(height - grille.d2 / 2 - 20, 300)) - space.floor;
  const spots = Array.from({ length: each }, (_, i) => Math.round(((i + 0.5) * L) / each));
  const add = (['front', 'back'] as const).flatMap((side) =>
    spots.map((along): WallVent => ({ side, along, up, d: grille.d, d2: grille.d2 })),
  );
  return { ...base, state: 'less', add };
}

export function atticOf(space: Space, code: CodeId, w: Weather | null, pitch: number): AtticSpace | null {
  if (space.attic === null) return null;
  const want = atticWant(code, w, (space.length * space.width) / M2, pitch);
  return { kind: 'attic', state: 'later', want, slot: (want.free / 2 / ((2 * space.length) / 1000)) * 1000, high: want.free / 2 };
}

/** Gaps of roofs and walls whose layers are drawn: the thinnest of each. */
export function gapsOf(e: Envelope, code: CodeId, w: Weather | null, find: Find): readonly GapSpace[] {
  const thinnest = (all: readonly GapSpace[]) => (all.length ? [all.reduce((a, b) => (b.gap < a.gap ? b : a))] : []);
  const gapIn = (face: Envelope['faces'][number]) => {
    const { isVented, beyond } = pieOf(face, code, find);
    const [first] = beyond;
    const gap = isVented && first?.material === null ? first.thickness : 0;
    return { gap, free: (gap / 1000) * (1 - (first?.crossedBy?.share ?? 0)) };
  };
  const roofs = e.faces.flatMap((face): GapSpace[] => {
    if (face.kind !== 'roof' || !face.slices.some((s) => s.role === 'insulation')) return [];
    const run = (face.area * Math.cos((face.tilt * Math.PI) / 180)) / (e.spec.length / 1000);
    const want = roofGapWant(code, w, run, face.tilt);
    const own = gapIn(face);
    return [{ kind: 'roof', ...own, want, state: own.gap >= want.gap - 0.5 && own.free >= (want.low ?? 0) * 0.995 ? 'ok' : 'less' }];
  });
  const facade = facadeWant(code);
  const walls = e.faces.flatMap((face): GapSpace[] => {
    const own = face.kind === 'wall' && facade ? gapIn(face) : null;
    return own?.gap && facade
      ? [{ kind: 'facade', ...own, want: facade, state: own.gap >= facade.gap - 0.5 ? 'ok' : facade.isAdvised ? 'advice' : 'less' }]
      : [];
  });
  return [...thinnest(roofs), ...thinnest(walls)];
}

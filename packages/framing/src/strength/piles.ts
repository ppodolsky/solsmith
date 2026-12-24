import { bladeStrength, heave, leastDepth, pilesApart, screwPile, steel, type CodeId } from '@buildkit/norms';
import { G, rusted, shapeOf, sidePush, type GroundWater, type KnownSoil } from '@buildkit/physics';
import { bladeBelow, memberLength } from '../model/geometry';
import { substanceOf, widthOfPile, type Material, type StickMaterial } from '../materials/materials';
import type { FramingModel, Member } from '../model/model';
import { sticksOf, type Find } from './bodies';
import { most, worstOf, type Check, type CheckKind, type PartVerdict } from './types';
import { massOf } from '../materials/weight';

/** A pile and what stands on it, kN: design loads, the posts, and the part of the roof that never leaves. */
export interface PileLoad {
  readonly m: Member;
  readonly mat: StickMaterial;
  readonly down: number;
  readonly up: number;
  readonly weight: number;
  readonly rests: number;
  /** Level of the soil that holds it, mm: fresh fill is not that. */
  readonly ground: number;
}
/** Another pile, how far off, and how wide it is where it is widest, mm. */
interface Next {
  readonly m: Member;
  readonly far: number;
  readonly wide: number;
}
/** The other piles round each one, near enough to matter, the nearest first. */
export type NextTo = (m: Member) => readonly Next[];
const FAR = 2600; // mm
export function nextTo(model: Pick<FramingModel, 'items'>, find: Find): NextTo {
  const piles = sticksOf(model, find).filter(({ m }) => m.role === 'pile');
  return (m) =>
    piles
      .flatMap((o) => {
        const far = Math.hypot(o.m.start.x - m.start.x, o.m.start.y - m.start.y);
        return o.m.id === m.id || far > FAR ? [] : [{ m: o.m, far, wide: widthOfPile(o.mat) }];
      })
      .sort((a, b) => a.far - b.far);
}

export interface PileSite {
  readonly nextTo: NextTo;
  readonly code: CodeId;
  readonly soil: KnownSoil;
  readonly water: GroundWater | undefined;
  /** m; null when not known. */
  readonly frost: number | null;
  /** kN from the side on the worst one. */
  readonly side: number;
  /** What frost lifts with is multiplied by this; the loads have it in them. */
  readonly margin: number;
}

const MORE = 6000; // mm
/** More piles share these. */
const SHARED: readonly CheckKind[] = ['soil', 'pull', 'shaft', 'blade', 'side'];

/** Screw piles with one blade: the soil round them, the frost in it, and their own steel. Others are left out of `checked`. */
export function checkPile(
  piles: readonly PileLoad[],
  { code, soil, water, frost, side, margin, nextTo: near }: PileSite,
  catalogue: readonly Material[],
): {
  parts: PartVerdict[];
  checked: ReadonlySet<string>;
  /** The checks of a pile if it were of another size and `length` long, mm. */
  other: (p: PileLoad, mat: StickMaterial, length?: number) => readonly Check[] | null;
} {
  const apart = pilesApart(code);
  /** The pile that is too close, or the closest to that; those of the same size change their size together. */
  const closest = (m: Member, mat: StickMaterial) => {
    const all = near(m).map((o) => ({
      ...o,
      least: apart.value * Math.max(widthOfPile(mat), o.m.material === m.material ? widthOfPile(mat) : o.wide),
    }));
    return all.length ? most(all, (o) => o.least / Math.max(1, o.far)) : null;
  };
  /** As it is, or `longer` by so many mm, or of another size. */
  const check = (
    { m, mat: own, down, up, weight: posts, rests, ground }: PileLoad,
    mat = own,
    longer = 0,
  ): { depth: number; checks: Check[] } | null => {
    const below = bladeBelow(m, mat);
    if (below === null || !mat.pile?.helix) return null;
    const { diameter, thickness } = mat.pile.helix;
    const head = Math.max(m.start.z, m.end.z) - ground;
    const depth = below + longer - head;
    const [blade, shaft] = [diameter / 1000, mat.width / 1000];
    const kg = massOf(m, () => mat) * (1 + longer / memberLength(m));
    const weight = (kg * G) / 1000 + posts;
    const pull = up - 0.9 * weight;
    const can = screwPile(code, soil, {
      blade,
      shaft,
      depth: depth / 1000,
      count: piles.length,
      pulled: pull > 0,
      frozen: frost ?? 0,
      ...(water && { water }),
    });
    if (!can) return null;
    const press = down + 1.1 * weight * margin;
    const of = (kind: CheckKind, value: number, c: { value: number; how: string; ref: Check['ref'] }): Check => ({ kind, use: value / c.value, value, allowed: c.value, how: c.how, ref: c.ref }); // prettier-ignore
    const deep = (kind: CheckKind, least: number, ref: Check['ref']): Check => ({ kind, use: least / depth, value: depth, allowed: least, how: '', ref }); // prettier-ignore

    const thin = substanceOf(mat) === 'steel' ? rusted(mat) : mat; // a millimetre all round in its life
    const shape = shapeOf(thin);
    const metal = steel(code);
    // held where the soil is firm enough: 5 ft down, 10 ft in soft soil
    const free = Math.max(0, head) + (soil === 'soft' ? 3048 : 1524);
    const column = metal.compression((2 * free) / shape.rMin);
    const kN = (MPa: number) => (MPa * shape.area) / 1000;
    const plate = bladeStrength(code, thickness, blade, shaft);
    const checks = [
      of('soil', press, can.down),
      ...(pull > 0 ? [of('pull', pull, can.up)] : []),
      deep('depth', leastDepth(soil, diameter), { doc: 'sp24', clause: '7.2.10' }),
      of('shaft', press, { value: kN(column.value), how: `${column.how} × ${Math.round(shape.area)} / 1000`, ref: column.ref }),
      of('blade', press, {
        value: (plate * Math.PI * blade ** 2) / 4,
        how: `${Math.round(plate)} × π × ${blade}² / 4`,
        ref: metal.bending.ref,
      }),
    ];
    const next = closest(m, mat);
    if (next) checks.push({ kind: 'apart', use: next.least / Math.max(1, next.far), value: next.far, allowed: next.least, how: '', ref: apart.ref }); // prettier-ignore
    if (side > 0) {
      const moment = (metal.bending.value * shape.W) / 1e6;
      const arm = Math.max(0, head) / 1000;
      checks.push(of('side', side, { value: sidePush(soil, shaft, arm, moment) / 2, how: `H / 2, M = ${moment.toFixed(2)}`, ref: { doc: 'broms', clause: '' } })); // prettier-ignore
    }
    if (frost) {
      checks.push(deep('frost', frost * 1000, { doc: 'sp22', clause: '5.5.3, 5.5.4' }));
      const usual = heave(soil, shaft, frost, water);
      const lifts = { ...usual, value: usual.value * margin };
      if (depth > frost * 1000 && lifts.value > 0) {
        const holds = can.grip.value + rests + 0.9 * weight;
        checks.push({ kind: 'heave', use: lifts.value / holds, value: lifts.value, allowed: holds, how: `${can.grip.how} + ${(rests + 0.9 * weight).toFixed(1)}`, ref: lifts.ref }); // prettier-ignore
      }
    }
    return { depth, checks };
  };

  const judged = piles.flatMap((p) => {
    const now = check(p);
    return now && now.depth > 0 ? [{ p, ...now, use: worstOf(now.checks) }] : [];
  });
  const parts = [...new Set(judged.map((j) => j.p.m.material))].map((material): PartVerdict => {
    const alike = judged.filter((j) => j.p.m.material === material);
    const { p, checks, depth, use } = alike.reduce((a, b) => (b.use > a.use ? b : a));
    const base = { kind: 'pile', material, count: alike.length, id: p.m.id, use, checks, span: depth } as const;
    if (use <= 1) return base;
    const isClose = checks.some((c) => c.kind === 'apart' && c.use > 1);
    const next = isClose ? closest(p.m, p.mat) : null;
    const others = (all: readonly Check[]) => worstOf(all.filter((c) => c.kind !== 'apart'));
    if (next && others(checks) <= 1) return { ...base, apart: { least: next.least, id: next.m.id } };
    const length = memberLength(p.m);
    const enough = (mat: StickMaterial) =>
      [length, ...mat.stock].find((l) => {
        const then = l >= length && l <= length + MORE ? check(p, mat, l - length) : null;
        return !!then && others(then.checks) <= 1;
      });
    const longer = enough(p.mat);
    const better = catalogue
      .filter((m): m is StickMaterial => m.kind === 'stick' && (m.pile?.helix?.diameter ?? 0) > p.mat.pile!.helix!.diameter)
      .sort((a, b) => a.pile!.helix!.diameter - b.pile!.helix!.diameter || a.width - b.width)
      .find((m) => enough(m));
    const helps = !isClose && worstOf(checks.filter((c) => !SHARED.includes(c.kind))) <= 1;
    return {
      ...base,
      ...(next && { apart: { least: next.least, id: next.m.id } }),
      better: better?.id ?? null,
      ...(better ? { betterLength: enough(better) } : {}),
      ...(longer ? { longer } : {}),
      ...(helps ? { more: Math.ceil(alike.length * use) } : {}),
    };
  });
  const other = (p: PileLoad, mat: StickMaterial, length = memberLength(p.m)) => {
    const now = check(p, mat, length - memberLength(p.m));
    return now && now.depth > 0 ? now.checks : null;
  };
  return { parts, checked: new Set(judged.map((j) => j.p.m.id)), other };
}

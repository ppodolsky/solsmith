import { heave, onGround, PRACTICE, underFooting, type CodeId } from '@buildkit/norms';
import { G, type KnownSoil } from '@buildkit/physics';
import { isPad, type Material, type StickMaterial } from '../materials/materials';
import { isUpright, memberFrame, memberLength } from '../model/geometry';
import type { LoadSite } from '../model/model';
import { massOf } from '../materials/weight';
import { add, dot, scale, sub } from '@buildkit/geometry/vec3';
import type { Stick } from './bodies';
import type { PileLoad } from './piles';
import type { Regulated } from './regulated';
import { worstOf, type Check, type Need, type PartVerdict } from './types';

/** Slabs that a deck stands on: whether the soil under their gravel bears them, and whether the code lets a deck stand so. */

const TOUCHES = 2; // mm
/** The gravel round a slab carries as well, and no more than that is counted. */
const ROUND = 2 * PRACTICE.bed.value.round;

/** How far beside the middle of a slab what lies on it is, along it and across it, mm. */
function asideOf({ m, mat }: Stick, all: readonly Stick[]): readonly [number, number] {
  const head = m.start.z > m.end.z ? m.start : m.end;
  const half = mat.width / 2;
  const on = all.flatMap((s) => {
    if (s.m.role === 'pile' || isUpright(s.m)) return [];
    const { dir, side } = memberFrame(s.m);
    const to = sub(head, s.m.start);
    const at = dot(to, dir);
    const [from, till] = [Math.max(0, at - half), Math.min(memberLength(s.m), at + half)];
    const isOver = till > from && Math.abs(dot(to, side)) < half + s.mat.width / 2;
    if (!isOver || Math.abs(s.m.start.z - s.mat.height / 2 - head.z) > TOUCHES) return [];
    return [{ dir, side, middle: add(s.m.start, scale(dir, (from + till) / 2)) }];
  });
  const [first] = on;
  if (!first) return [0, 0];
  const middle = scale(
    on.map((x) => x.middle).reduce((a, b) => add(a, b)),
    1 / on.length,
  );
  const off = sub(middle, head);
  return [Math.abs(dot(off, first.dir)), Math.abs(dot(off, first.side))];
}

export interface PadSite {
  readonly code: CodeId;
  readonly soil: KnownSoil;
  readonly margin: number;
  readonly sticks: readonly Stick[];
}
export interface JudgedPads {
  readonly parts: readonly PartVerdict[];
  /** What another slab in the same place would come to. */
  other: (p: PileLoad, mat: StickMaterial) => readonly Check[] | null;
  /** mm that its beam lies beside the middle of it. */
  aside: (p: PileLoad) => number;
}

export function checkPads(pads: readonly PileLoad[], { code, soil, margin, sticks }: PadSite, catalogue: readonly Material[]): JudgedPads {
  const bears = underFooting(code, soil);
  if (!bears) return { parts: [], other: () => null, aside: () => 0 };
  const aside = new Map(pads.map((p) => [p.m.id, asideOf(p, sticks)]));
  const check = (p: PileLoad, mat: StickMaterial = p.mat): Check[] => {
    // a beam at the edge of one slab lies at the edge of a larger one as well
    const more = (mat.width - p.mat.width) / 2;
    const [a, b] = aside.get(p.m.id)!.map((e) => mat.width - 2 * (e > 1 ? Math.max(0, e + more) : 0) + ROUND) as [number, number];
    const allowed = (bears.kPa * a * b) / 1e6;
    const value = p.down + 1.1 * margin * ((massOf(p.m, () => mat) * G) / 1000 + p.weight);
    const how = `${bears.kPa.toFixed(0)} × ${(a / 1000).toFixed(2)} × ${(b / 1000).toFixed(2)}`;
    return [{ kind: 'soil', use: value / allowed, value, allowed, how, ref: bears.ref }];
  };
  const parts = [...new Set(pads.map((p) => p.m.material))].map((material): PartVerdict => {
    const judged = pads.filter((p) => p.m.material === material).map((p) => ({ p, checks: check(p) }));
    const worst = judged.reduce((x, y) => (worstOf(y.checks) > worstOf(x.checks) ? y : x));
    const use = worstOf(worst.checks);
    const span = Math.max(...judged.map(({ p }) => memberLength(p.m)));
    const base = { kind: 'pad', material, count: judged.length, id: worst.p.m.id, use, checks: worst.checks, span } as const;
    if (use <= 1) return base;
    const better = catalogue
      .filter((m): m is StickMaterial => isPad(m) && m.width > worst.p.mat.width)
      .sort((x, y) => x.width - y.width)
      .find((m) => judged.every(({ p }) => worstOf(check(p, m)) <= 1));
    return { ...base, better: better?.id ?? null, more: Math.ceil(judged.length * use) };
  });
  return { parts, other: (p, mat) => (isPad(mat) ? check(p, mat) : null), aside: (p) => Math.max(...aside.get(p.m.id)!) };
}

/** The limits of a code for decks that have no footings, by the worst of those on slabs. */
export function standsFree(code: CodeId, decks: readonly Regulated[], sticks: ReadonlyMap<string, Pick<Stick, 'mat'>>): Check[] {
  const limit = onGround(code);
  if (!limit || !decks.length) return [];
  const heights = decks.map(({ surface, ids, bearers }) => {
    const [board, joist] = [sticks.get(ids[0]!)?.mat.width ?? 0, sticks.get(bearers[0]!.id)?.mat.height ?? 0];
    return surface.top * 1000 - (limit.of === 'joists' ? board + joist : 0);
  });
  const of = (kind: 'over' | 'plan', value: number, allowed: number): Check => ({ kind, use: value / allowed, value, allowed, how: '', ref: limit.ref }); // prettier-ignore
  return [
    of('over', Math.max(...heights), limit.height),
    of(
      'plan',
      decks.reduce((s, r) => s + r.plan, 0),
      limit.area,
    ),
  ];
}
/** The verdict of slabs with those limits in it. */
export function withLimits(parts: readonly PartVerdict[], limits: readonly Check[], pads: readonly PileLoad[]): PartVerdict[] {
  const [first] = pads;
  if (!limits.length || !first) return [...parts];
  const span = memberLength(first.m);
  const bare: PartVerdict = { kind: 'pad', material: first.m.material, count: pads.length, id: first.m.id, use: 0, checks: [], span };
  return (parts.length ? parts : [bare]).map((p) => {
    const checks = [...p.checks, ...limits];
    return { ...p, checks, use: worstOf(checks) };
  });
}

/** What goes with a deck that has nothing in the ground; `frost`: m, null when not known. */
export function needsOfPads({ code, soil, water }: LoadSite, frost: number | null): Need[] {
  const isCalm = frost === 0 || (!!soil && soil !== 'bad' && heave(soil, 1, 1, water).value === 0);
  const none = { down: 0, up: 0 };
  return [
    ...(isCalm ? [] : [{ kind: 'loose', ...none } as const]),
    ...(onGround(code)?.withoutBeams ? [{ kind: 'office', ...none } as const] : []),
  ];
}

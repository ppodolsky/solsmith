import { combinationsOf, terraceRules, IRC_DECK, TIMBER, type Ref } from '@buildkit/norms';
import { groundOf } from '../model/ground';
import { isUpright, itemPoints, memberLength, boundsOf, type Bounds } from '../model/geometry';
import { isWood, type StickMaterial } from '../materials/materials';
import type { FramingModel, LoadSite, Member } from '../model/model';
import { itemMass } from '../materials/weight';
import { sticksOf, type Find, type Stick } from './bodies';
import type { AirOf } from './damp';
import type { Bearer, Regulated } from './regulated';
import { worstOf, type Check, type Need, type PartVerdict } from './types';

/**
 * Terraces: boards with gaps between them on joists, under the sky. The boards are sticks and not a
 * surface, so what each joist bears is found from where they cross. A foot on one board, and a push
 * on the railing, are checked here; everything below goes the way of any other floor.
 */

type Part = Pick<FramingModel, 'items' | 'land'>;

/** A board on joists: the places along it, mm, where they are, and which. */
interface Laid {
  readonly s: Stick;
  readonly box: Bounds;
  readonly along: 'x' | 'y';
  readonly on: readonly { readonly at: number; readonly m: Member }[];
}
const NEXT = 30; // mm between boards at most
const TOUCHES = 2;

function laidIn(model: Part, find: Find): Laid[] {
  const all = sticksOf(model, find).filter((s) => !isUpright(s.m));
  const joists = all.filter((s) => s.m.role === 'joist').map((s) => ({ s, box: boundsOf(itemPoints(s.m, find))! }));
  return all.flatMap((s): Laid[] => {
    if (s.m.role !== 'decking') return [];
    const box = boundsOf(itemPoints(s.m, find))!;
    const along = box.max.x - box.min.x > box.max.y - box.min.y ? 'x' : 'y';
    const across = along === 'x' ? 'y' : 'x';
    const on = joists.flatMap(({ s: j, box: b }) => {
      const isUnder = Math.abs(b.max.z - box.min.z) < TOUCHES && b.min[across] < box.max[across] - 1 && b.max[across] > box.min[across] + 1;
      const isCrossing = b.max[across] - b.min[across] > b.max[along] - b.min[along];
      const at = (b.min[along] + b.max[along]) / 2;
      return isUnder && isCrossing && at > box.min[along] - 1 && at < box.max[along] + 1 ? [{ at, m: j.m }] : [];
    });
    return [{ s, box, along, on: on.sort((a, b) => a.at - b.at) }];
  });
}

/** Boards that share joists, or lie side by side, are one deck. */
function decksIn(boards: readonly Laid[]): Laid[][] {
  const decks: { boards: Laid[]; ids: Set<string> }[] = [];
  const near = (a: Bounds, b: Bounds) => (['x', 'y', 'z'] as const).every((k) => a.min[k] < b.max[k] + NEXT && b.min[k] < a.max[k] + NEXT);
  for (const b of boards) {
    const ids = new Set(b.on.map((o) => o.m.id));
    const mine = decks.filter((d) => [...ids].some((id) => d.ids.has(id)) || d.boards.some((o) => o.s.m.group === b.s.m.group && near(o.box, b.box))); // prettier-ignore
    const next = { boards: [...mine.flatMap((d) => d.boards), b], ids: new Set([...mine.flatMap((d) => [...d.ids]), ...ids]) };
    for (const d of mine) decks.splice(decks.indexOf(d), 1);
    decks.push(next);
  }
  return decks.map((d) => d.boards);
}

export interface Terraces {
  readonly surfaces: readonly Regulated[];
  /** Everything they are made of, whose weight is in them. */
  readonly taken: ReadonlySet<string>;
}
const OF_DECKS: readonly Member['role'][] = ['decking', 'joist', 'beam', 'fascia', 'rail', 'step'];

/** The terraces of a model as surfaces that the code has a load for. */
export function terracesIn(model: Part, find: Find): Terraces {
  const decks = decksIn(laidIn(model, find));
  if (!decks.length) return { surfaces: [], taken: new Set() };
  // the frame, the railing and the stairs of a terrace weigh on it, wherever they are
  const groups = new Set(decks.flatMap((d) => d.flatMap((b) => b.s.m.group ?? [])));
  const own = model.items.filter((i): i is Member => i.kind === 'member' && !!i.group && groups.has(i.group) && OF_DECKS.includes(i.role));
  const taken = new Set([...own.map((m) => m.id), ...decks.flatMap((d) => d.flatMap((b) => [b.s.m.id, ...b.on.map((o) => o.m.id)]))]);
  const ground = groundOf(model);
  const plans = decks.map((boards) => boards.reduce((s, b) => s + areaOf(b), 0));
  const surfaces = decks.map((boards, k): Regulated => {
    const bearing = new Map<string, { m: Member; area: number }>();
    const steps: number[] = [];
    for (const { box, along, on, s } of boards) {
      const wide = s.mat.height + (s.mat.deck?.gap[0] ?? 0);
      on.forEach(({ at, m }, i) => {
        const [before, after] = [on[i - 1]?.at, on[i + 1]?.at];
        if (after !== undefined) steps.push(after - at);
        const from = before === undefined ? box.min[along] : (before + at) / 2;
        const to = after === undefined ? box.max[along] : (after + at) / 2;
        const old = bearing.get(m.id) ?? { m, area: 0 };
        bearing.set(m.id, { m, area: old.area + (to - from) * wide });
      });
    }
    const bearers = [...bearing.values()].map(({ m, area }): Bearer => ({ id: m.id, width: area / memberLength(m) }));
    const plan = [...bearing.values()].reduce((s, b) => s + b.area, 0) / 1e6;
    const boxes = boards.map((b) => b.box);
    const box = boxes.reduce((a, b) => boundsOf([a.min, a.max, b.min, b.max])!);
    // of several parts of one terrace each has as much of its frame as of its boards
    const group = boards[0]!.s.m.group;
    const mates = decks.flatMap((d, i) => (d[0]!.s.m.group === group ? [plans[i]!] : []));
    const share = group ? plans[k]! / mates.reduce((a, b) => a + b, 0) : 1;
    const things = group ? own.filter((m) => m.group === group) : boards.flatMap((b) => [b.s.m, ...b.on.map((o) => o.m)]);
    const kg = [...new Set(things)].map((i) => itemMass(i, find));
    const kPa = (of: 'steel' | 'wood' | 'other') => (kg.reduce((s, m) => s + m[of], 0) * share * 9.81) / 1000 / Math.max(plan, 1e-6);
    const low = Math.min(...[box.min, box.max].flatMap((p) => [box.min, box.max].map((q) => ground(p.x, q.y))));
    const [length, depth] = [box.max.x - box.min.x, box.max.y - box.min.y].map((v) => v / 1000) as [number, number];
    steps.sort((a, b) => a - b);
    return {
      id: boards.map((b) => b.s.m.id).sort()[0]!,
      subject: 'floor',
      ids: boards.map((b) => b.s.m.id),
      area: plan,
      plan,
      spacing: steps[Math.floor(steps.length / 2)] ?? null,
      bearers,
      supports: [],
      surface: {
        ...{ subject: 'floor', use: 'terrace', shape: 'mono', slope: 0, length, depth, blocked: false },
        ...{ top: Math.max(0.1, (box.max.z - low) / 1000), mid: Math.max(0.1, (box.max.z - low) / 1000) },
        weight: { steel: kPa('steel'), wood: kPa('wood'), other: kPa('other') },
      },
    };
  });
  return { surfaces, taken };
}
const areaOf = ({ s, box, along }: Laid) => (box.max[along] - box.min[along]) * s.mat.height;

interface On {
  readonly model: Part;
  readonly site: LoadSite;
  readonly find: Find;
  readonly grade: string;
  readonly margin: number;
  readonly airOf: AirOf;
}

/** Boards under a foot, and the posts of the railing under a push, of these terraces. */
export function terraceParts(surfaces: readonly { readonly r: Regulated }[], on: On) {
  const { model, find } = on;
  const ids = new Set(surfaces.flatMap((x) => x.r.ids));
  const boards = laidIn(model, find).filter((b) => ids.has(b.s.m.id));
  const groups = new Set(boards.flatMap((b) => b.s.m.group ?? []));
  const own = sticksOf(model, find).filter(({ m }) => !!m.group && groups.has(m.group));
  const parts = [...boardParts(boards, on), ...stepParts(own, on)];
  const rail = railOf(own, on);
  return { parts: [...parts, ...(rail ? [rail.part] : [])], needs: rail ? [rail.need] : [] };
}

const HOW = (...parts: readonly (number | string)[]) => parts.map((p) => (typeof p === 'number' ? String(Number(p.toFixed(2))) : p)).join(' × '); // prettier-ignore

/** Of a load in the middle times the span: the moment in a board on two supports, and in the end span of one on more. */
const MOMENT = { alone: 1 / 4, along: 0.2 } as const;
/** Bending of a board that lies flat, by a foot between its supports. */
function trodden(mat: StickMaterial, span: number, id: string, part: number, { site, grade, margin, airOf }: On): Check | null {
  const { spot } = terraceRules(site.code);
  if (!spot || !isWood(mat)) return null;
  const factor = Math.max(...combinationsOf(site.code).strength.map((c) => c.live('terrace')));
  const timber = TIMBER[site.code].resist({ width: mat.height, height: mat.width, shared: false }, grade, 0, 'live', airOf(id));
  if (!timber) return null;
  const W = (mat.height * mat.width ** 2) / 6;
  const value = (factor * margin * spot.value * 1000 * span * part) / W;
  const { bending: a } = timber;
  return { kind: 'bending', use: value / a.value, value, allowed: a.value, how: `${HOW(factor, `${spot.value} kN`)}; ${a.how}`, ref: a.ref, ...(a.damp && { damp: a.damp }) }; // prettier-ignore
}

function boardParts(boards: readonly Laid[], on: On): PartVerdict[] {
  const by = new Map<string, { part: PartVerdict; count: number }>();
  for (const { s, on: joists } of boards) {
    const { mat, m } = s;
    const span = Math.max(0, ...joists.slice(1).map((j, i) => j.at - joists[i]!.at));
    if (!span) continue;
    const reach = mat.deck?.reach;
    const isByCode = mat.deck?.by === 'screws' && on.site.code === 'us';
    const ref: Ref = isByCode ? { doc: 'ircDeck', clause: IRC_DECK.boards.clause } : { doc: 'decking', clause: '' };
    const foot = mat.deck?.isTabled ? null : trodden(mat, span, m.id, joists.length > 2 ? MOMENT.along : MOMENT.alone, on);
    const checks: Check[] = [
      ...(reach ? [{ kind: 'reach', use: span / (reach + 1), value: span, allowed: reach, unit: 'span', how: '', ref } as const] : []), // prettier-ignore
      ...(foot ? [foot] : []),
    ];
    if (!checks.length) continue;
    const use = worstOf(checks);
    const old = by.get(mat.id);
    const part: PartVerdict = { kind: 'board', material: mat.id, count: 0, id: m.id, use, checks, span, ...(use > 1 && { better: null, closer: Math.min(span / use, reach ?? Infinity) }) }; // prettier-ignore
    by.set(mat.id, { part: old && old.part.use >= use ? old.part : part, count: (old?.count ?? 0) + 1 });
  }
  return [...by.values()].map(({ part, count }) => ({ ...part, count }));
}

/** Treads of stairs, each under one foot. */
function stepParts(own: readonly Stick[], on: On): PartVerdict[] {
  const treads = own.filter(({ m, mat }) => m.role === 'step' && Math.abs(m.start.z - m.end.z) < 1 && mat.width < mat.height);
  const worst = treads.sort((a, b) => memberLength(b.m) - memberLength(a.m))[0];
  const check = worst && trodden(worst.mat, memberLength(worst.m), worst.m.id, MOMENT.alone, on);
  if (!worst || !check) return [];
  const { use } = check;
  return [{ kind: 'step', material: worst.mat.id, count: treads.length, id: worst.m.id, use, checks: [check], span: memberLength(worst.m), ...(use > 1 && { better: null }) }]; // prettier-ignore
}

/** From the top of the frame down to the upper of the two bolts of a post, and from the bottom up to where its heel presses, mm. */
const BOLTS = { down: 40, heel: 15 } as const;
/** Posts of a railing: the push at its top bends them over the upper bolt. */
function railOf(own: readonly Stick[], { site, grade, margin, airOf }: On): { readonly part: PartVerdict; readonly need: Need } | null {
  const posts = own.filter(({ m, mat }) => m.role === 'rail' && isUpright(m) && Math.min(mat.width, mat.height) >= POST);
  const joist = own.find(({ m }) => m.role === 'joist')?.mat.height;
  const boards = own.filter(({ m }) => m.role === 'decking');
  if (!posts.length || !joist || !boards.length) return null;
  const top = Math.max(...boards.map(({ m, mat }) => m.start.z + mat.width / 2));
  const under = top - boards[0]!.mat.width;
  const { push } = terraceRules(site.code);
  const factor = Math.max(...combinationsOf(site.code).strength.map((c) => c.live('terrace')));
  const apart = widest(posts.map(({ m }) => m));
  const force = factor * margin * Math.max((push.line * apart) / 1000, push.one); // kN
  const { m, mat } = posts[0]!;
  const lever = Math.max(m.start.z, m.end.z) - under + BOLTS.down;
  const timber = TIMBER[site.code].resist({ width: mat.width, height: mat.height, shared: false }, grade, 0, 'live', airOf(m.id));
  if (!timber || !isWood(mat)) return null;
  const { bending: a } = timber;
  const value = (force * 1000 * lever) / ((mat.width * mat.height ** 2) / 6);
  const how = push.line * apart > push.one * 1000 ? HOW(factor, `${push.line} kN/m`, apart / 1000) : HOW(factor, `${push.one} kN`);
  const check: Check = { kind: 'bending', use: value / a.value, value, allowed: a.value, how: `${how}; ${a.how}`, ref: push.ref, ...(a.damp && { damp: a.damp }) }; // prettier-ignore
  const arm = joist - BOLTS.down - BOLTS.heel;
  const pull = (force * (lever + arm)) / arm;
  const { use } = check;
  return {
    part: {
      kind: 'rail',
      material: mat.id,
      count: posts.length,
      id: m.id,
      use,
      checks: [check],
      span: lever,
      ...(use > 1 && { better: null }),
    },
    need: { kind: 'railing', down: pull, up: 0, pieces: 2 },
  };
}
const POST = 60; // mm: thinner ones fill the railing
/** Between posts next to each other along one edge at most, mm. */
function widest(posts: readonly Member[]): number {
  const gaps = (['x', 'y'] as const).flatMap((k) => {
    const o = k === 'x' ? 'y' : 'x';
    const lines = new Map<number, number[]>();
    for (const { start: p } of posts) lines.set(Math.round(p[o] / 10), [...(lines.get(Math.round(p[o] / 10)) ?? []), p[k]]);
    return [...lines.values()].flatMap((at) => at.sort((a, b) => a - b).slice(1).map((v, i) => v - at[i]!)); // prettier-ignore
  });
  // across a flight of stairs, or a corner into the deck, there is no railing
  return Math.max(1000, ...gaps.filter((g) => g <= 1501));
}

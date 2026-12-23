import { SDPWS, windFactor, type CodeId } from '@buildkit/norms';
import { axis, FT, LBF, locate, solveBeam, within, type Bar, type End } from '@buildkit/physics';
import { isUpright, memberLength } from '../model/geometry';
import type { FramingModel, Panel } from '../model/model';
import { BOTH_WALLS, FULL_STUD, UNEVEN } from './assumed';
import { barsOf, sticksOf, type Find } from './bodies';
import type { Piece } from './sticks';
import type { Check, Doubt } from './types';

type Part = Pick<FramingModel, 'items'>;

/** Plates in one line with what the roof brings to them, N under every load, and from which roofs. */
export interface WallLine {
  readonly plates: readonly Bar[];
  readonly force: readonly number[];
  /** mm of plates. */
  readonly run: number;
  readonly from: ReadonlySet<string>;
}

/** lb per ft in kN per m. */
const LINE = LBF / FT / 1000;
const inLine = (a: Bar, b: Bar) => Math.abs(a.dir.x * b.dir.x + a.dir.y * b.dir.y) > 0.99 && locate(a, b.at).off < 200;

/** Walls the roof lies on, by lines; `ends` under every load, in the same order. */
export function wallLines(model: Part, find: Find, ends: readonly (readonly End[])[]): WallLine[] {
  const bars = new Map(barsOf(model, find, (m) => m.role === 'plate').map((b) => [b.id, b]));
  const lines: { plates: Bar[]; force: number[]; from: Set<string> }[] = [];
  ends[0]!.forEach((e, i) => {
    const bar = e.on === 'wall' ? bars.get(e.id) : undefined;
    if (!bar) return;
    let line = lines.find((l) => inLine(l.plates[0]!, bar));
    if (!line) lines.push((line = { plates: [], force: ends.map(() => 0), from: new Set() }));
    line.plates.push(bar);
    ends.forEach((all, k) => (line.force[k]! += all[i]!.force));
    e.from.forEach((r) => line.from.add(r));
  });
  return lines.map((l) => ({ ...l, run: l.plates.reduce((s, p) => s + p.run, 0) }));
}

/** Boards that hold studs and stiffen a wall: thick enough, upright, and not the roof's own. */
function boards(model: Part, find: Find): Panel[] {
  return model.items.filter((i): i is Panel => {
    if (i.kind !== 'panel' || i.role !== 'sheathing') return false;
    const m = find(i.material);
    const z = i.points.map((p) => p.z);
    return m?.kind === 'sheet' && m.thickness >= SDPWS.sheathed.value.least && Math.max(...z) - Math.min(...z) > 1000;
  });
}

/** Off a line in plan, mm, for every corner of a board. */
const alongside = (p: Panel, b: Bar) => p.points.every((q) => locate(b, q).off < 300);

/** Studs and headers under a roof, with their share of it and of the wind, kPa, on the wall. */
export function studs(
  model: Part,
  find: Find,
  lines: readonly WallLine[],
  wallWind: number,
): { sticks: Piece[][]; doubts: { code: Doubt; id: string }[] } {
  const sticks: Piece[][] = [];
  const doubts: { code: Doubt; id: string }[] = [];
  const clad = boards(model, find);
  const headers = barsOf(model, find, (m) => m.role === 'header');
  const made = new Map(sticksOf(model, find).map((s) => [s.m.id, s.mat]));
  for (const line of lines) {
    const own = model.items.flatMap((i) => {
      if (i.kind !== 'member' || i.role !== 'stud' || !isUpright(i)) return [];
      const mat = find(i.material);
      const head = i.end.z > i.start.z ? i.end : i.start;
      const under = line.plates.some((bar) => {
        const { t, off } = locate(bar, head);
        return off < bar.width && within(t, bar, bar.width) && head.z < axis(bar, 0) && head.z > axis(bar, 0) - 300;
      });
      return mat?.kind === 'stick' && under ? [{ m: i, mat, length: memberLength(i) }] : [];
    });
    const longest = Math.max(0, ...own.map((s) => s.length));
    const full = own.filter((s) => s.length >= FULL_STUD * longest);
    if (!full.length) {
      doubts.push({ code: 'studs', id: line.plates[0]!.id });
      continue;
    }
    const held = clad.some((p) => alongside(p, line.plates[0]!));
    const even = (wallWind * line.run) / full.length / 1000;
    for (const { m, mat, length } of full) {
      sticks.push(
        line.force.map((force): Piece => {
          const push = (force / full.length) * UNEVEN;
          const pressed = Math.max(0, push) / (mat.width * mat.height);
          const base = { kind: 'stud', id: m.id, mat, turned: mat.width > mat.height, shared: true, push, cos: 1, length, pressed, from: line.from, stiff: true } as const; // prettier-ignore
          // sheets keep a stud from bending along the wall; without them it can go either way
          return { ...base, beam: held ? solveBeam(length, [0, length], { even, points: [] }) : null };
        }),
      );
    }
    // over an opening the header carries what the plate above it brings
    for (const b of headers.filter((h) => inLine(line.plates[0]!, h))) {
      const plies = headers.filter((o) => inLine(o, b) && Math.abs(locate(o, b.at).t) < 200 && Math.abs(axis(o, 0) - axis(b, 0)) < 50);
      sticks.push(
        line.force.map((force): Piece => {
          const beam = solveBeam(b.run, [0, b.run], { even: force / line.run / plies.length, points: [] });
          return { kind: 'beam', id: b.id, mat: made.get(b.id)!, turned: b.turned, shared: false, beam, push: 0, cos: 1, length: b.run, pressed: 0, from: line.from }; // prettier-ignore
        }),
      );
    }
  }
  return { sticks, doubts };
}

const inside = (u: number, z: number, ring: readonly (readonly [number, number])[]): boolean => {
  let odd = false;
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length]!;
    if (a[1] > z !== b[1] > z && u < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) odd = !odd;
  });
  return odd;
};

/** m of a wall sheathed from bottom to top; narrow pieces count for less, and too narrow ones not at all. */
function sheathedRun(wall: readonly Bar[], sheets: readonly Panel[], bottom: number): number {
  const [line] = wall;
  const own = sheets.filter((p) => alongside(p, line!));
  const height = axis(line!, 0) - bottom;
  if (!own.length || height <= 0) return 0;
  const faces = own.map((p) => [p.points, ...p.holes].map((ring) => ring.map((q) => [locate(line!, q).t, q.z] as const)));
  const at = wall.flatMap((b) => [locate(line!, b.at).t, locate(line!, b.at).t + b.run * (b.dir.x * line!.dir.x + b.dir.y * line!.dir.y)]);
  const [from, to] = [Math.min(...at), Math.max(...at)];
  const STEP = 50;
  const { narrow, narrowest } = SDPWS.shape.value;
  let [sum, piece] = [0, 0];
  const close = () => {
    const slim = height / piece;
    if (slim <= narrowest) sum += piece * Math.min(1, narrow / slim);
    piece = 0;
  };
  for (let u = from + STEP / 2; u < to; u += STEP) {
    const whole = [0.05, 0.25, 0.5, 0.75, 0.95].every((k) =>
      faces.some(([outer, ...holes]) => inside(u, bottom + k * height, outer!) && !holes.some((h) => inside(u, bottom + k * height, h))),
    );
    if (whole) piece += STEP;
    else if (piece) close();
  }
  if (piece) close();
  return sum / 1000;
}

/**
 * Wind from the side: the walls along it hold what the roof passes on and half of what blows on the
 * walls across it, each by the strip nearest to it. Null for want of two sheathed walls each way.
 */
export function racking(
  model: Part,
  find: Find,
  lines: readonly WallLine[],
  { code, sideways, wallWind }: { code: CodeId; sideways: number; wallWind: number },
): Check | null {
  const near = lines.flatMap((l) => l.plates);
  const house = model.items.find((i) => i.id === near[0]!.id)?.group;
  const plates = barsOf(model, find, (m) => m.role === 'plate' && (!house || m.group === house));
  const levels = plates.map((b) => axis(b, 0));
  const [top, bottom] = [Math.max(...levels), Math.min(...levels)];
  const walls: Bar[][] = [];
  for (const b of plates.filter((p) => axis(p, 0) > top - 20)) {
    const wall = walls.find((w) => inLine(w[0]!, b));
    if (wall) wall.push(b);
    else walls.push([b]);
  }
  const sheets = boards(model, find);
  // the American value is for wind without its factor, whatever the code of the site
  const { force, spruce, factor } = SDPWS.sheathed.value;
  const by = code === 'us' ? factor : windFactor(code);
  const holds = force * spruce * by * LINE;
  const checks: Check[] = [];
  for (const k of ['x', 'y'] as const) {
    const other = k === 'x' ? 'y' : 'x';
    const along = walls
      .filter((w) => Math.abs(w[0]!.dir[k]) > 0.99)
      .map((w) => ({ at: w[0]!.at[other], run: sheathedRun(w, sheets, bottom) }))
      .sort((a, b) => a.at - b.at);
    const firm = along.filter((w) => w.run > 0);
    if (firm.length < 2) return null;
    const [first, last] = [along[0]!.at, along.at(-1)!.at];
    const all = Math.max(1, last - first);
    const pushed = sideways + (BOTH_WALLS * wallWind * all * ((top - bottom) / 2)) / 1e6;
    firm.forEach((w, i) => {
      const from = i ? (firm[i - 1]!.at + w.at) / 2 : first;
      const to = i < firm.length - 1 ? (firm[i + 1]!.at + w.at) / 2 : last;
      const value = (pushed * (to - from)) / all / w.run;
      checks.push({ kind: 'rack', use: value / holds, value, allowed: holds, how: `${force} × ${spruce} × ${by} lb/ft`, ref: { doc: 'sdpws', clause: SDPWS.sheathed.clause } }); // prettier-ignore
    });
  }
  return checks.reduce((a, b) => (b.use > a.use ? b : a));
}

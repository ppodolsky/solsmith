import { boltPasses, EN1993, ISO1496, screwHolds, SCREWS, underFooting, type CodeId, type Entry } from '@buildkit/norms';
import { G, type KnownSoil } from '@buildkit/physics';
import type { Vec3 } from '@buildkit/geometry/vec3';
import type { Box, FramingModel } from '../model/model';
import { UNEVEN } from './assumed';
import { most, worstOf, type Check, type Force, type Need, type PartVerdict } from './types';

/** Two braces at 45° take a push. */
const HALF = Math.SQRT1_2;

/** What the joints and footings of a structure have to hold, kN. */
export interface Loads {
  /** The worst rafter on its beam, and the worst beam on its post; null when there are none. */
  readonly rafter: Force | null;
  readonly beam: Force | null;
  /** Wood between the straps of a beam and its post, mm. */
  readonly strapped: number;
  readonly tie: { readonly force: number; readonly thinner: number; readonly thicker: number } | null;
  /** On one batten where it crosses a rafter; null without battens. */
  readonly batten: number | null;
  /** Pressing and lifting a roof sheet, kPa, and how far apart battens hold it, mm; null for floors. */
  readonly sheet: (Force & { readonly step: number | null }) | null;
  /** The worst end of a joist that hangs on a rim or a wall; null when there are none. */
  readonly hung?: Force | null;
  /** The worst beam that lies against the side of a post, all its boards together; null when there are none. */
  readonly sides?: Force | null;
  /** From the side on all of it. */
  readonly sideways: number;
  /** It stands on nothing but its posts. */
  readonly onPosts: boolean;
  readonly boxes: readonly (Force & { readonly box: Box })[];
  /** Those with nothing drawn under their corners yet. */
  readonly footed: readonly (Force & { readonly box: Box })[];
  readonly feet: readonly Force[];
  /** Posts on a slab. */
  readonly onSlab: readonly Force[];
  /** Walls: on all of them, how long they are, m, and what of their own weight is not in that, kN per m. */
  readonly walls: (Force & { readonly run: number; readonly weight: number }) | null;
}

interface On {
  readonly code: CodeId;
  readonly grade: string;
  readonly soil: KnownSoil | null;
  /** m; null when not known. */
  readonly frost: number | null;
  /** Of a container with what is in it, t. */
  readonly cargo: number;
  readonly margin: number;
}

/** Whether something is at the sides of a box, seen from above. */
const isAt = (p: Vec3, { origin: o, size: s }: Box): boolean =>
  p.x > o.x - BESIDE && p.x < o.x + s.x + BESIDE && p.y > o.y - BESIDE && p.y < o.y + s.y + BESIDE;
const BESIDE = 100; // mm
const roundUp = (mm: number, step = 50) => Math.ceil(mm / step - 1e-6) * step;
const pieces = (force: number, each: number, least: number) => Math.max(least, Math.ceil(force / each - 1e-9));

/** What the model does not show, worked out. */
export function needsOf(l: Loads, model: Pick<FramingModel, 'items'>, on: On): Need[] {
  const { code, grade, soil, frost, margin } = on;
  const bolt = (a: number, b: number) => boltPasses(a, b).value;
  const needs: Need[] = [];
  if (l.rafter) needs.push({ kind: 'screws', ...l.rafter, pieces: pieces(l.rafter.up, screwHolds(code, grade, SCREWS.frame).value, 2) });
  if (l.hung) needs.push({ kind: 'hangers', ...l.hung });
  if (l.sides) needs.push({ kind: 'sides', ...l.sides, pieces: pieces(Math.max(l.sides.down, l.sides.up), bolt(l.strapped, 100), 2) });
  if (l.beam && l.beam.up > 0) needs.push({ kind: 'straps', ...l.beam, pieces: pieces(l.beam.up, 2 * bolt(l.strapped, l.strapped), 1) });
  if (l.tie) needs.push({ kind: 'ties', down: l.tie.force, up: 0, pieces: pieces(l.tie.force, bolt(l.tie.thinner, l.tie.thicker), 2) });
  if (l.batten !== null) needs.push({ kind: 'battens', down: 0, up: l.batten, pieces: pieces(l.batten, screwHolds(code, grade, SCREWS.batten).value, 1) }); // prettier-ignore
  if (l.boxes.length) {
    // those in the lower corners hold something else
    const clamps = model.items.filter(
      (i) =>
        i.kind === 'part' && i.part === 'corner-clamp' && l.boxes.some(({ box: b }) => i.at.z > b.origin.z + b.size.z / 2 && isAt(i.at, b)),
    ).length;
    const up = l.boxes.reduce((s, b) => s + b.up, 0);
    if (clamps) needs.push({ kind: 'clamps', down: (l.sideways / clamps) * UNEVEN, up: (up / clamps) * UNEVEN, pieces: clamps });
    else needs.push({ kind: 'anchor', down: l.sideways, up });
  }
  if (l.onPosts) needs.push({ kind: 'braces', down: l.sideways * HALF, up: 0, pieces: pieces(l.sideways * HALF, bolt(45, 100), 1) });

  const bears = soil && underFooting(code, soil);
  if (bears) {
    const deep = frost === null ? {} : { deep: frost * 1000 };
    const square = (force: number) => Math.max(200, roundUp(Math.sqrt(force / bears.kPa) * 1000));
    if (l.feet.length) {
      const down = Math.max(...l.feet.map((f) => f.down));
      needs.push({ kind: 'footing', down, up: Math.max(...l.feet.map((f) => f.up)), size: square(down), ...deep });
    }
    if (l.onSlab.length) {
      const down = most(l.onSlab, (f) => f.down).down;
      needs.push({ kind: 'rib', down, up: 0, size: square(down) });
    }
    if (l.walls) {
      const down = (l.walls.down / l.walls.run) * UNEVEN + l.walls.weight;
      needs.push({ kind: 'strip', down, up: l.walls.up / l.walls.run, size: Math.max(200, roundUp((down / bears.kPa) * 1000)), ...deep });
    }
    if (l.footed.length) {
      const corner = (on.cargo * G * 1.2 * margin + most(l.footed, (b) => b.down).down * UNEVEN) / 4;
      needs.push({ kind: 'corner', down: corner, up: 0, size: square(corner), ...deep });
    }
  }
  if (l.sheet) needs.push({ kind: 'sheet', down: l.sheet.down, up: l.sheet.up, ...(l.sheet.step ? { size: l.sheet.step } : {}) });
  return needs;
}

/** A container under a roof, by the tests every one of them has passed. */
export function containerPart({ box, down }: Force & { readonly box: Box }, sideways: number, cargo: number): PartVerdict {
  const { cornerPost, racking } = ISO1496;
  const { sheet, stress } = EN1993.containerWall.value;
  const tested = ({ value, clause }: Pick<Entry<{ test: number; spare: number }>, 'value' | 'clause'>) => ({
    allowed: value.test / value.spare,
    how: `${value.test} / ${value.spare}`,
    ref: { doc: 'iso1496', clause } as const,
  });
  const of = (kind: Check['kind'], value: number, c: Pick<Check, 'allowed' | 'how' | 'ref'>): Check => ({ kind, use: value / c.allowed, value, ...c }); // prettier-ignore
  const checks = [
    of('corner', (cargo * G + down * UNEVEN) / 4, tested(cornerPost)),
    of('wall', down / (Math.max(box.size.x, box.size.y) / 1000), {
      allowed: sheet * stress,
      how: `${sheet} × ${stress}`,
      ref: { doc: 'en1993', clause: EN1993.containerWall.clause },
    }),
    of('sway', sideways, tested(racking)),
  ];
  return { kind: 'box', material: '', count: 1, id: box.id, use: worstOf(checks), checks, span: 0 };
}

import { vec, type Vec3 } from '@buildkit/geometry/vec3';
import { onModule, splitRun } from './layout';
import type { Material, StickMaterial } from '../materials/materials';
import { Builder, SpecError, type Generated } from './builder';

/** Walls by where they stand: front is y = 0, then right, back, left. */
export const WALLS = ['front', 'right', 'back', 'left'] as const;
export type WallSide = (typeof WALLS)[number];

export interface Opening {
  readonly id: string;
  readonly wall: WallSide;
  readonly kind: 'door' | 'window';
  /** From the left end of the wall seen from outside, mm; sizes are the rough opening. */
  readonly offset: number;
  readonly width: number;
  readonly height: number;
  /** Height of the opening's bottom above the floor; 0 for doors. */
  readonly sill: number;
}

export interface HouseSpec {
  readonly origin: Vec3;
  readonly length: number;
  readonly width: number;
  /** Height of the frame, bottom of the sole plate to top of the top plate. */
  readonly height: number;
  readonly stud: string;
  readonly studSpacing: number;
  /** Sole and top plates; as wide as the studs are deep. */
  readonly plate: string;
  readonly topPlates: 1 | 2;
  readonly header: string;
  readonly openings: readonly Opening[];
  readonly sheathing: string | null;
  readonly insulation: string | null;
  readonly joist: string | null;
  readonly joistSpacing: number;
  readonly subfloor: string | null;
}

/** A wall in its own plane: `at(u, z, depth)` with u along it and depth inwards from the outer face. */
interface Wall {
  readonly side: WallSide;
  readonly length: number;
  at(u: number, z: number, depth: number): Vec3;
  readonly inward: Vec3;
}

/** Ordinary sticks and surfaces of a stud-frame house; its footprint can carry a roof. */
export function generateHouse(spec: HouseSpec, find: (id: string) => Material | undefined, group: string, name: string): Generated {
  const stick = (id: string): StickMaterial => {
    const m = find(id);
    if (m?.kind !== 'stick') throw new SpecError('needsStick');
    return m;
  };
  const stud = stick(spec.stud);
  const plate = stick(spec.plate);
  const [t, depth] = [stud.width, stud.height];
  const pt = plate.width;
  if (Math.abs(plate.height - depth) > 0.5) throw new SpecError('plateWidth');
  if (!(spec.length >= 1000 && spec.width >= 1000)) throw new SpecError('houseTooSmall');
  if (!(spec.height >= 1000 && spec.height <= 6000)) throw new SpecError('wallHeight');
  if (!(spec.studSpacing >= 150 && spec.joistSpacing >= 150)) throw new SpecError('spacing');

  const b = new Builder(group);
  const { x: ox, y: oy } = spec.origin;
  const { length: L, width: W } = spec;
  let floor = spec.origin.z;

  if (spec.joist) {
    const j = stick(spec.joist);
    const longest = Math.max(...j.stock);
    // rim joists along both long sides, joists between them across the width
    for (const y of [j.width / 2, W - j.width / 2])
      for (const r of splitRun(0, L, [], longest).runs)
        b.stick('joist', j, vec(ox + r.from, oy + y, floor + j.height / 2), vec(ox + r.to, oy + y, floor + j.height / 2));
    for (const x of onModule(L, spec.joistSpacing, j.width))
      b.stick('joist', j, vec(ox + x, oy + j.width, floor + j.height / 2), vec(ox + x, oy + W - j.width, floor + j.height / 2));
    if (W - 2 * j.width > longest) b.note({ code: 'floatingJoint' });
    floor += j.height;
    const sub = spec.subfloor ? find(spec.subfloor) : undefined;
    if (sub?.kind === 'sheet') {
      b.panel('sheathing', sub.id, [vec(ox, oy, floor), vec(ox + L, oy, floor), vec(ox + L, oy + W, floor), vec(ox, oy + W, floor)]);
      floor += sub.thickness;
    }
  }

  const side = W - 2 * depth; // short walls stand between the long ones
  const walls: Wall[] = [
    { side: 'front', length: L, at: (u, z, d) => vec(ox + u, oy + d, floor + z), inward: vec(0, 1, 0) },
    { side: 'right', length: side, at: (u, z, d) => vec(ox + L - d, oy + depth + u, floor + z), inward: vec(-1, 0, 0) },
    { side: 'back', length: L, at: (u, z, d) => vec(ox + L - u, oy + W - d, floor + z), inward: vec(0, -1, 0) },
    { side: 'left', length: side, at: (u, z, d) => vec(ox + d, oy + W - depth - u, floor + z), inward: vec(1, 0, 0) },
  ];
  if (side < 500) throw new SpecError('houseTooSmall');

  const H = spec.height;
  const plateTop = H - spec.topPlates * pt; // underside of the top plates
  const header = stick(spec.header);
  const mid = depth / 2;
  const sheet = spec.sheathing ? find(spec.sheathing) : undefined;
  const wool = spec.insulation ? find(spec.insulation) : undefined;

  for (const w of walls) {
    // offsets are given for the whole façade; short walls start one wall thickness in
    const shift = w.side === 'right' || w.side === 'left' ? depth : 0;
    const openings = spec.openings
      .filter((o) => o.wall === w.side)
      .map((o) => ({ ...o, from: o.offset - shift, to: o.offset - shift + o.width, sill: o.kind === 'door' ? 0 : o.sill }))
      .sort((p, q) => p.from - q.from);
    openings.forEach((o, i) => {
      const next = openings[i + 1];
      if (!(o.width >= 200 && o.height >= 200 && o.sill >= 0)) throw new SpecError('openingSize');
      if (o.from < 2 * t || o.to > w.length - 2 * t) throw new SpecError('openingOutside');
      if (o.kind === 'window' && o.sill < pt + t) throw new SpecError('openingSill');
      if (o.sill + o.height + header.height > plateTop + 1e-6) throw new SpecError('openingTooHigh', plateTop - header.height - o.sill);
      if (next && next.from - o.to < 4 * t) throw new SpecError('openingsOverlap');
    });

    const post = (role: 'stud' | 'sill', u: number, z0: number, z1: number) => {
      if (z1 - z0 > 1) b.stick(role, stud, w.at(u, z0, mid), w.at(u, z1, mid), { up: w.inward });
    };
    const flat = (role: 'plate' | 'sill', from: number, to: number, z: number, joints: readonly number[]) => {
      const m = role === 'plate' ? plate : stud;
      for (const r of splitRun(from, to, joints, Math.max(...m.stock)).runs)
        b.stick(role, m, w.at(r.from, z + m.width / 2, mid), w.at(r.to, z + m.width / 2, mid), { up: w.inward });
    };

    const grid = onModule(w.length, spec.studSpacing, t);
    const free = grid.filter((u) => !openings.some((o) => u > o.from - 2.5 * t && u < o.to + 2.5 * t));

    // plates: the sole is cut out at doors
    let from = 0;
    for (const o of openings.filter((p) => p.kind === 'door')) {
      flat('plate', from, o.from, 0, grid);
      from = o.to;
    }
    flat('plate', from, w.length, 0, grid);
    for (let i = 0; i < spec.topPlates; i++) {
      // joints of the second plate move to other studs
      const joints = grid.filter((_, k) => k % 2 === i % 2);
      flat('plate', 0, w.length, plateTop + i * pt, joints);
    }

    for (const u of free) post('stud', u, pt, plateTop);
    for (const o of openings) {
      const head = o.sill + o.height;
      for (const [king, jack] of [
        [o.from - 1.5 * t, o.from - 0.5 * t],
        [o.to + 1.5 * t, o.to + 0.5 * t],
      ] as const) {
        post('stud', king, pt, plateTop);
        post('stud', jack, pt, head);
      }
      const pieces = Math.max(1, Math.min(2, Math.floor(depth / header.width)));
      for (let i = 0; i < pieces; i++) {
        const d = pieces === 1 ? mid : i === 0 ? header.width / 2 : depth - header.width / 2;
        b.stick('header', header, w.at(o.from - t, head + header.height / 2, d), w.at(o.to + t, head + header.height / 2, d));
      }
      const cripples = grid.filter((u) => u > o.from + t && u < o.to - t);
      for (const u of cripples) post('stud', u, head + header.height, plateTop);
      if (o.sill > 0) {
        flat('sill', o.from, o.to, o.sill - t, []);
        for (const u of [o.from + t / 2, ...cripples, o.to - t / 2]) post('stud', u, pt, o.sill - t);
      }
    }

    // surfaces: sheathing covers the whole façade, insulation the wall between the plates
    const surface = (role: 'sheathing' | 'insulation', id: string, u0: number, u1: number, z0: number, z1: number, d: number) => {
      const outline = [w.at(u0, z0, d)];
      const holes: Vec3[][] = [];
      for (const o of openings) {
        const head = o.sill + o.height;
        // a door cuts into the bottom edge, a window is a hole
        if (o.sill <= z0) outline.push(w.at(o.from, z0, d), w.at(o.from, head, d), w.at(o.to, head, d), w.at(o.to, z0, d));
        else holes.push([w.at(o.from, o.sill, d), w.at(o.from, head, d), w.at(o.to, head, d), w.at(o.to, o.sill, d)]);
      }
      outline.push(w.at(u1, z0, d), w.at(u1, z1, d), w.at(u0, z1, d));
      b.panel(role, id, outline, holes);
    };
    if (sheet?.kind === 'sheet') surface('sheathing', sheet.id, -shift, w.length + shift, 0, H, 0);
    if (wool?.kind === 'slab') {
      if (wool.thickness > depth) b.note({ code: 'insulationTooThick' });
      surface('insulation', wool.id, 0, w.length, pt, plateTop, Math.min(wool.thickness, depth));
    }
  }

  const footprint = { origin: spec.origin, length: L, width: W, top: floor + H };
  return b.done({ name, footprint });
}

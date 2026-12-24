import { RAD, vec, type Vec3 } from '@buildkit/geometry/vec3';
import { evenly, splitRun } from './layout';
import { panelThickness, type Material, type StickMaterial } from '../materials/materials';
import type { Footprint, Role } from '../model/model';
import { CLAMP } from '../materials/parts';
import { ROOF_DROP } from '../materials/iso-container';
import { Builder, limit, SpecError, type Generated } from './builder';
import { coatRole, knownCoat, type Coat } from './coats';
import type { Pose } from '../model/pose';
import { asMade, putAt } from './place';
import { drivePile, fixingPlaces, fixPost, MIN_POST_WIDTH, packShift, placesBetween, tieDown, type PileUnder, type Taken } from './fixings';

/** From a bolt to the side of a timber post, mm: three times its Ø. */
export const BOLT_EDGE = 3 * 12;

/**
 * `mono`: one slope between the two long sides. `gable`: two slopes and a ridge.
 * `canopy`: one slope on three support lines — A and B on the long sides, C a row of posts in front.
 */
export type RoofShape = 'mono' | 'gable' | 'canopy';

export interface RoofSpec {
  readonly shape: RoofShape;
  /** What it goes on, in the axes of that: its length along X. */
  readonly base: Footprint;
  /** How the corner of the base stands in the drawing, with the roof; as it is given when left out. */
  readonly pose?: Pose;
  /** Level the canopy posts stand on. */
  readonly ground: number;
  /** Degrees. */
  readonly pitch: number;
  /** How much higher than it could lie, mm: posts fill the gap. */
  readonly raise?: number;
  /** Which way a single slope runs down: `back` to support line A at the front of the base, away from a canopy; `front` to line B at its back. */
  readonly fall: 'back' | 'front';
  /** From support line B to the row of posts, centre to centre. */
  readonly canopySpan: number;
  /** From the edge of the base to the centre of the beam on it; null sets the beam flush. */
  readonly inset: number | null;
  /** Level overhang past the edges, mm. */
  readonly eaves: number;
  readonly sides: number;
  /** Overhang on the right, where X grows, when it is another one than on the left; so a roof can be moved along. */
  readonly right?: number | null;
  readonly rafter: string;
  readonly rafterSpacing: number;
  /** `continuous` rafters run over the middle support where stock allows; `split` ones are joined there. */
  readonly rafterRun: 'continuous' | 'split';
  /** Piles that posts beside a container keep clear of; without them they stand at its corner fittings, and between those. */
  readonly taken?: Taken;
  /** Beam (wall plate) under the rafters; null sits them straight on the base. */
  readonly beam: string | null;
  readonly post: string;
  readonly postSpacing: number;
  readonly ridge: string | null;
  readonly tie: string | null;
  readonly counterBatten: string | null;
  readonly batten: string | null;
  readonly battenSpacing: number;
  readonly sheathing: string | null;
  readonly membrane: string | null;
  readonly insulation: string | null;
  /** Further layers over the rooms, from the rafters down. */
  readonly inside?: readonly Coat[];
  readonly fascia: string | null;
  readonly covering: string | null;
  /**
   * How it is held to a container whose underside is at `bottom`. Without it the roof only rests on
   * the base.
   *
   * - `posts`: on long posts from the ground up, clamped to the sides of the container;
   * - `top`: on beams lying on the container, tied down to the same clamps and brackets.
   */
  readonly mount?: { readonly by: 'posts' | 'top'; readonly bottom: number } | null;
  /** A pile under every post that stands on the ground. */
  readonly piles?: PileUnder | null;
}

/** Clear height between a container's top and the beams over it: room for the rail brackets, mm. */
export const MOUNT_CLEARANCE = 60;

type Find = (id: string) => Material | undefined;

interface Slope {
  /** Level of the underside of the rafters at `y`. */
  under: (y: number) => number;
  /** Lower end of the plan range, upper end of it. */
  readonly y0: number;
  readonly y1: number;
  /** +1 when the roof climbs with y. */
  readonly rise: 1 | -1;
  /** Support centre lines inside the range. */
  readonly supports: readonly number[];
}

const MIN_POST = 50;
/** Least height by which the pieces that tie a beam down overlap it, mm. */
const MIN_GRIP = 50;

/** Of the piece beside a joint of a tie: room on both sides for the bolts that take the thrust of a wide roof, mm; own estimate. */
const SPLICE = 1200;

/** Ordinary sticks and surfaces of a roof over `spec.base`. */
export function generateRoof(spec: RoofSpec, find: Find, group: string, name: string): Generated {
  const { base, pose = asMade(base.origin) } = spec;
  return putAt(roofAsMade(spec, find, group, name), base.origin, pose, find);
}

function roofAsMade(spec: RoofSpec, find: Find, group: string, name: string): Generated {
  const stick = (id: string): StickMaterial => {
    const m = find(id);
    if (m?.kind !== 'stick') throw new SpecError('needsStick');
    return m;
  };
  const optional = (id: string | null) => (id ? stick(id) : null);
  if (!(spec.pitch >= 1 && spec.pitch <= 60)) throw new SpecError('pitch');
  if (!(spec.base.length >= 500 && spec.base.width >= 500)) throw new SpecError('baseTooSmall');
  if (!(spec.rafterSpacing >= 100 && spec.battenSpacing >= 50 && spec.postSpacing >= 200)) throw new SpecError('spacing');
  const [left, right] = [spec.sides, spec.right ?? spec.sides];
  const raise = spec.raise ?? 0;
  limit('raise', raise);
  if (!(spec.eaves >= 0 && left >= 0 && right >= 0)) throw new SpecError('overhang');

  const b = new Builder(group);
  const { origin: o, length: L, width: W, top } = spec.base;
  const rafter = stick(spec.rafter);
  const beam = optional(spec.beam);
  const post = stick(spec.post);
  const tan = Math.tan(spec.pitch * RAD);
  const cos = Math.cos(spec.pitch * RAD);
  const beamH = beam?.height ?? 0;
  const beamW = beam?.width ?? rafter.width;
  const mount = spec.mount ?? null;
  if (mount && !beam) throw new SpecError('beamNeeded');
  /** On long posts beside the container; or on beams on top of it, tied down by `cleat`s: offcuts of the rafters. */
  const beside = mount?.by === 'posts';
  const cleat = mount?.by === 'top' ? [rafter, post].find((m) => m.height >= MIN_POST_WIDTH) : undefined;
  if ((beside && post.width < MIN_POST_WIDTH) || (mount?.by === 'top' && !cleat)) throw new SpecError('postTooNarrow', MIN_POST_WIDTH);
  // what is bolted to the clamps stands outside the container, a clamp's thickness off its side
  const outside = beside ? CLAMP.thickness + post.height : cleat ? CLAMP.thickness + cleat.width : 0;
  const inset = beside ? post.height / 2 - outside : cleat ? beamW / 2 - CLAMP.thickness : (spec.inset ?? beamW / 2);
  const bearsAt = beside ? top + MOUNT_CLEARANCE : cleat ? top + rafter.width : top;
  /** Where posts from the ground start: on their piles, level with the container, or on the ground. */
  const footing = mount && spec.piles ? mount.bottom : spec.ground;
  if (inset * 2 >= W) throw new SpecError('inset');
  const longest = (m: StickMaterial) => Math.max(...m.stock);

  // support lines across the building, relative to the base
  const [yA, yB] = [inset, W - inset];
  const lines = [
    { y: yA, level: bearsAt },
    { y: yB, level: bearsAt },
  ];
  if (spec.shape === 'canopy') {
    if (!(spec.canopySpan >= 300)) throw new SpecError('canopySpan');
    if (!beam) throw new SpecError('beamNeeded');
    lines.push({ y: yB + spec.canopySpan, level: footing });
  }

  const bearing = bearsAt + beamH + raise;
  const slopes: Slope[] = [];
  if (spec.shape === 'gable') {
    const mid = W / 2;
    const half = (optional(spec.ridge)?.width ?? 0) / 2;
    slopes.push(
      { under: (y) => bearing + (y - yA) * tan, y0: -outside - spec.eaves, y1: mid - half, rise: 1, supports: [yA] },
      { under: (y) => bearing + (yB - y) * tan, y0: mid + half, y1: W + outside + spec.eaves, rise: -1, supports: [yB] },
    );
  } else {
    const rise = spec.fall === 'back' ? 1 : -1;
    // as low as it goes with every beam on the base clear of it
    const c = Math.max(...lines.slice(0, 2).map((l) => l.level + beamH - rise * l.y * tan)) + raise;
    const front = spec.shape === 'canopy' ? lines[2]!.y + Math.max(beamW, beside ? post.height : 0) / 2 : W + outside;
    slopes.push({
      under: (y) => c + rise * y * tan,
      y0: -outside - spec.eaves,
      y1: front + spec.eaves,
      rise,
      supports: lines.map((l) => l.y),
    });
  }

  const [x0, x1] = [-left, L + right];
  const rafterXs = evenly(x1 - x0, spec.rafterSpacing, rafter.width).map((x) => x + x0);
  const shift = cleat ? packShift(rafter) : 0;
  const between = beside && spec.taken ? placesBetween(L, spec.postSpacing, spec.taken) : null;
  const mounted = between ?? (mount ? fixingPlaces(L, spec.postSpacing, shift) : null);
  /** Where beams on top of a container lie on their packing: joints and posts go right over it. */
  const packed = mounted?.map((x, i) => (i === 0 || i === mounted.length - 1 ? x : x + shift));

  const at = (x: number, y: number, z: number): Vec3 => vec(o.x + x, o.y + y, z);

  /** Sticks along the building, joined over `supports` where they are longer than stock. */
  const along = (
    role: Role,
    m: StickMaterial,
    y: number,
    z: number,
    supports: readonly number[],
    up?: Vec3,
    resting = false,
    ends: readonly [number, number] = [x0, x1],
  ) => {
    const { runs, floating } = splitRun(...ends, supports, longest(m));
    if (floating && !resting) b.note({ code: 'floatingJoint' });
    for (const r of runs) b.stick(role, m, at(r.from, y, z), at(r.to, y, z), up ? { up } : {});
  };

  // beams and posts
  for (const l of lines) {
    const slope = slopes.length > 1 && l.y > W / 2 ? slopes[1]! : slopes[0]!;
    const under = slope.under(l.y);
    const long = beside && l !== lines[2];
    let level = long ? footing : l.level;
    let gap = under - beamH - level;
    if (cleat && beam && l !== lines[2]) {
      // a beam along the container carries short posts where the roof is higher; too low for them, blocks do
      const sill = gap >= beamH + MIN_POST;
      const blocks = !sill && gap > 1 ? gap : 0;
      if (blocks) b.note({ code: 'thinPacking', value: blocks });
      const upper = level + blocks + beamH;
      const out = l === lines[0] ? -1 : 1;
      const [near, far] = [l.y + (out * beamW) / 2, l.y + out * (beamW / 2 + cleat.width)];
      // the pieces end below the rafters going over them
      const end = sill ? upper : Math.min(upper, slope.under(near) - 2, slope.under(far) - 2);
      if (end < upper - beamH + MIN_GRIP) throw new SpecError('steepOnTop');
      tieDown(b, {
        xs: mounted!,
        y: l.y,
        side: l === lines[0] ? 0 : W,
        turn: out < 0 ? 2 : 0,
        top,
        cleat,
        end,
        pack: rafter,
        beam,
        blocks,
        at,
      });
      // it carries posts only, so it need not reach out with the roof
      if (sill) along('plate', beam, l.y, level + beamH / 2, packed!, undefined, true, [0, L]);
      else {
        along('plate', beam, l.y, under - beamH / 2, packed!, undefined, true);
        continue;
      }
      level += beamH;
      gap -= beamH;
    }
    const onPosts = gap > 1;
    if (l === lines[2]) {
      if (gap < MIN_POST) throw new SpecError('canopyBelowGround');
      if (gap < 2000) b.note({ code: 'lowHeadroom', value: gap });
    } else if (onPosts && !beam) throw new SpecError('beamNeeded');
    else if (onPosts && gap < MIN_POST) b.note({ code: 'thinPacking', value: gap });
    const posts = onPosts ? ((cleat && l !== lines[2] ? packed : mounted) ?? evenly(L, spec.postSpacing, post.width)) : [];
    posts.forEach((x, i) => {
      b.stick('post', post, at(x, l.y, level), at(x, l.y, level + gap));
      if (long)
        fixPost(b, {
          at: at(x, l === lines[0] ? 0 : W, top),
          turn: l === lines[0] ? 2 : 0,
          depth: post.height,
          from: level,
          bottom: mount.bottom,
          corner: !between && (i === 0 || i === posts.length - 1),
        });
      if (spec.piles && (long || l === lines[2])) drivePile(b, spec.piles, stick(spec.piles.material), at(x, l.y, level));
    });
    // on a wall a joint may lie anywhere but near its ends, where the piece past it would tip over
    const inner = Math.max(1200, 4 * Math.max(left, right));
    const lies = Array.from({ length: Math.max(0, Math.floor((L - 2 * inner) / 100) + 1) }, (_, i) => inner + i * 100);
    if (beam) along(onPosts ? 'beam' : 'plate', beam, l.y, under - beamH / 2, onPosts ? posts : lies, undefined, !onPosts);
  }

  if (mount) {
    b.note({ code: 'clampsNotRated' });
    if (cleat) b.note({ code: 'shim', value: ROOF_DROP });
    const edge = (cleat ? cleat.height : post.width) / 2 - CLAMP.holes.x;
    if (edge < BOLT_EDGE) b.note({ code: 'edgeDistance', value: edge });
  }

  const insulation = spec.insulation ? find(spec.insulation) : undefined;
  if (insulation?.kind === 'slab' && insulation.thickness > rafter.height) b.note({ code: 'insulationTooThick' });

  for (const s of slopes) {
    /** Point on the slope, `d` above the underside of the rafters, square to the roof. */
    const on = (x: number, y: number, d: number) => at(x, y, s.under(y) + d / cos);
    const cut = s.rise * spec.pitch;
    const patch = (xa: number, xb: number, ya: number, yb: number, d: number) => [
      on(xa, ya, d),
      on(xb, ya, d),
      on(xb, yb, d),
      on(xa, yb, d),
    ];

    // rafters: a joint goes over a support; the blank also needs the slant of the plumb cut
    const reach = (longest(rafter) - rafter.height * tan) * cos;
    const inner = s.supports.filter((y) => y > s.y0 + 1 && y < s.y1 - 1);
    const middle = spec.shape === 'canopy' && spec.rafterRun === 'split' ? [yB] : [];
    const cuts = [s.y0, ...middle, s.y1];
    const runs = cuts.slice(1).flatMap((to, i) => {
      const r = splitRun(cuts[i]!, to, inner, reach);
      if (r.floating) b.note({ code: 'floatingJoint' });
      if (r.runs.length > 1) b.note({ code: 'splicedRafter' });
      return r.runs;
    });
    for (const x of rafterXs)
      for (const r of runs)
        b.stick('rafter', rafter, on(x, r.from, rafter.height / 2), on(x, r.to, rafter.height / 2), { cutStart: cut, cutEnd: cut });

    if (insulation) {
      const [ya, yb] = [Math.max(s.y0, Math.min(...s.supports)), spec.shape === 'gable' ? (s.rise > 0 ? s.y1 : s.y0) : Math.min(s.y1, yB)];
      for (let i = 1; i < rafterXs.length; i++) {
        const [xa, xb] = [rafterXs[i - 1]! + rafter.width / 2, rafterXs[i]! - rafter.width / 2];
        if (xb - xa > 1) b.panel('insulation', insulation.id, patch(xa, xb, Math.min(ya, yb), Math.max(ya, yb), 0));
      }
    }

    // layers over the rooms, from the rafters down: between the beams, and up to the ridge
    const [low, high] = [beam && yA + beamW / 2, beam && yB - beamW / 2].map((y, i) => y ?? (i ? W : 0)) as [number, number];
    const [ya, yb] = [Math.max(s.y0, low), Math.min(s.y1, high)];
    let into = 0;
    spec.inside?.forEach((c, i, all) => {
      const k = knownCoat(c, find);
      if (k.batten) {
        const m = k.batten;
        const isOnEdge = Math.abs(m.height - k.thickness) < Math.abs(m.width - k.thickness);
        const rad = spec.pitch * RAD;
        const up = isOnEdge ? vec(0, -s.rise * Math.sin(rad), cos) : vec(0, cos, s.rise * Math.sin(rad));
        for (const t of evenly((yb - ya) / cos, k.spacing, isOnEdge ? m.width : m.height)) {
          const y = ya + t * cos;
          along('furring', m, y, s.under(y) - (into + k.thickness / 2) / cos, rafterXs, up, true, [0, L]);
        }
      }
      if (k.panel)
        b.panel(coatRole(k.panel, 'in', i === all.length - 1), k.panel.id, patch(0, L, ya, yb, -into).reverse(), [], c.thickness);
      into += k.thickness;
    });

    // and from them up
    let d = rafter.height;
    const layer = (role: Role, id: string | null) => {
      const m = id ? find(id) : undefined;
      if (!m || m.kind === 'stick') return;
      b.panel(role, m.id, patch(x0, x1, s.y0, s.y1, d));
      d += panelThickness({}, m);
    };
    const counter = optional(spec.counterBatten);
    const batten = optional(spec.batten);
    if (!batten) layer('sheathing', spec.sheathing);
    layer('membrane', spec.membrane);
    if (counter) {
      const lie = vec(1, 0, 0);
      const { runs: pieces } = splitRun(s.y0, s.y1, [], longest(counter) * cos);
      for (const x of rafterXs)
        for (const r of pieces)
          b.stick('counterBatten', counter, on(x, r.from, d + counter.width / 2), on(x, r.to, d + counter.width / 2), { up: lie });
      d += counter.width;
    }
    if (batten) {
      const slope = (s.y1 - s.y0) / cos;
      const flat = vec(0, cos, s.rise * Math.sin(spec.pitch * RAD));
      for (const t of evenly(slope, spec.battenSpacing, batten.height)) {
        const y = s.y0 + t * cos;
        along('batten', batten, y, s.under(y) + (d + batten.width / 2) / cos, rafterXs, flat);
      }
      d += batten.width;
      layer('sheathing', spec.sheathing);
    }
    layer('covering', spec.covering);

    const fascia = optional(spec.fascia);
    if (fascia) {
      const ends = spec.shape === 'gable' ? [s.rise > 0 ? s.y0 : s.y1] : [s.y0, s.y1];
      for (const y of ends) {
        const out = y === s.y0 ? -1 : 1;
        along('fascia', fascia, y + (out * fascia.width) / 2, s.under(y) + rafter.height / cos - fascia.height / 2, rafterXs);
      }
    }
  }

  if (spec.shape === 'gable') {
    const s = slopes[0]!;
    const ridge = optional(spec.ridge);
    if (ridge) along('ridge', ridge, W / 2, s.under(s.y1) + rafter.height / cos - ridge.height / 2, rafterXs);
    const tie = optional(spec.tie);
    const { middle: line = 0 } = spec.base;
    const isJoined = !!tie && line > 0 && raise === 0 && W > longest(tie);
    // it lifts the ties to where they lie on the walls
    if (isJoined && beam) along('plate', beam, line, top + beamH / 2, [], undefined, true, [0, L]);
    if (tie)
      rafterXs.forEach((x, i) => {
        const tieX = x + (i === rafterXs.length - 1 ? -1 : 1) * ((rafter.width + tie.width) / 2);
        const z = bearing + tie.height / 2;
        const past = outside && beamW / 2 - inset; // over the beams, which stand outside the container
        const lay = (y: number, from: number, to: number) => b.stick('tie', tie, at(y, from, z), at(y, to, z));
        if (isJoined) {
          // end to end over the line of support, with a piece of the same board on the side away from the rafter
          lay(tieX, -past, line);
          lay(tieX, line, W + past);
          lay(tieX + Math.sign(tieX - x) * tie.width, line - SPLICE / 2, line + SPLICE / 2);
        } else lay(tieX, -past, W + past);
      });
  }

  const tops = slopes.flatMap((s) => [s.under(s.y0), s.under(s.y1)].map((z) => z + rafter.height / cos));
  b.note({ code: 'highSide', value: Math.max(...tops) - spec.ground });
  return b.done({ name });
}

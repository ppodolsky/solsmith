import { sub, type Vec3 } from '@buildkit/geometry/vec3';
import { rollFor } from '../model/geometry';
import type { StickMaterial } from '../materials/materials';
import type { Group, Item, Member, Panel, Part, Role, Turn } from '../model/model';
import type { PartId } from '../materials/parts';

/** Something the user should know about a generated frame; the app words it. */
export interface Note {
  readonly code:
    | 'splicedRafter' // rafters longer than stock are joined over a support
    | 'floatingJoint' // a joint that no support is under
    | 'tooWide' // wider than boards on both sides of the middle line reach, by `value`
    | 'postAtOpening' // a post of the middle line stands right behind a window or a door
    | 'thinPacking' // gap under a beam too small for a post
    | 'lowHeadroom' // clear height under the canopy beam
    | 'insulationTooThick'
    | 'clampsNotRated' // nobody has tested the clamps for a roof's loads
    | 'edgeDistance' // bolts nearer to the side of the post than usual for timber
    | 'shim' // gap left under a beam between the corner fittings
    | 'closePiles' // piles that would touch
    | 'vented' // render would have kept water in: cladding over a gap instead
    | 'settles' // walls of timber sink as they dry: openings need room over them
    | 'byHand' // changes made by hand, `value` of them, had no place in it when it was made again
    | 'terraceOver' // boards of a deck `value` mm over the doorstep: the ground is too near
    | 'noSteps' // no room for stairs from a deck that wants some
    | 'handrail' // stairs with so many steps want one
    | 'highSide'; // level of the highest point
  readonly value?: number;
}

export interface Generated {
  readonly items: readonly Item[];
  readonly group: Group;
  readonly notes: readonly Note[];
}

/** What can be built, mm: least and most; the app names them when it says no. */
export const LIMITS = {
  raise: [0, 10_000],
  pileLength: [300, 60_000],
  wallHeight: [1000, 6000],
  wallThick: [50, 1200],
  nailing: [50, 150],
} as const satisfies Readonly<Record<string, readonly [number, number]>>;
/** Throws when a size is not one that can be built. */
export function limit(what: keyof typeof LIMITS, mm: number): void {
  const [least, most] = LIMITS[what];
  if (!(mm >= least && mm <= most)) throw new SpecError(what);
}

/** Thrown when a specification cannot be built; `code` is worded by the app. */
export class SpecError extends Error {
  readonly code: string;
  readonly value?: number;
  /** Id of the thing it is about. */
  readonly about?: string;
  constructor(code: string, value?: number, about?: string) {
    super(value == null ? code : `${code}: ${value}`);
    this.name = 'SpecError';
    this.code = code;
    if (value != null) this.value = value;
    if (about) this.about = about;
  }
}

export interface StickOptions {
  /** Direction of the larger side; vertical when left out. */
  readonly up?: Vec3;
  readonly cutStart?: number;
  readonly cutEnd?: number;
  /** Side of the plate on the head of a pile. */
  readonly cap?: number | null;
}

/** Collects the items of one group under ids that are the same for the same input. */
export class Builder {
  readonly items: Item[] = [];
  private readonly notes = new Map<string, Note>();
  private n = 0;
  constructor(private readonly group: string) {}

  stick(role: Role, material: StickMaterial, start: Vec3, end: Vec3, o: StickOptions = {}): Member {
    const roll = o.up ? rollFor(sub(end, start), o.up) : 0;
    const m: Member = {
      id: this.id(),
      kind: 'member',
      group: this.group,
      role,
      material: material.id,
      start,
      end,
      roll: Math.abs(roll) < 1e-9 ? 0 : roll,
      cutStart: o.cutStart ?? 0,
      cutEnd: o.cutEnd ?? 0,
      ...(o.cap ? { cap: o.cap } : {}),
    };
    this.items.push(m);
    return m;
  }

  panel(
    role: Role,
    material: string,
    points: readonly Vec3[],
    holes: readonly (readonly Vec3[])[] = [],
    thickness?: number,
    nails?: number,
  ): Panel {
    const p: Panel = {
      id: this.id(),
      kind: 'panel',
      group: this.group,
      role,
      material,
      points,
      holes,
      ...(thickness === undefined ? {} : { thickness }),
      ...(nails === undefined ? {} : { nails }),
    };
    this.items.push(p);
    return p;
  }

  part(part: PartId, at: Vec3, turn: Turn, length?: number): Part {
    const p: Part = { id: this.id(), kind: 'part', group: this.group, part, at, turn, ...(length ? { length } : {}) };
    this.items.push(p);
    return p;
  }

  /** What goes on ducts, with its sizes. */
  put(part: Omit<Part, 'id' | 'kind' | 'group'>): Part {
    const p: Part = { id: this.id(), kind: 'part', group: this.group, ...part };
    this.items.push(p);
    return p;
  }

  /** Something of it as it is after all. */
  replace(old: Item, now: Item): void {
    this.items[this.items.indexOf(old)] = now;
  }

  note(n: Note): void {
    if (!this.notes.has(n.code)) this.notes.set(n.code, n);
  }

  done(group: Omit<Group, 'id'>): Generated {
    return { items: this.items, group: { ...group, id: this.group }, notes: [...this.notes.values()] };
  }

  private id(): string {
    return `${this.group}-${++this.n}`;
  }
}

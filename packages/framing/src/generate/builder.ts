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
    | 'thinPacking' // gap under a beam too small for a post
    | 'lowHeadroom' // clear height under the canopy beam
    | 'insulationTooThick'
    | 'clampsNotRated' // nobody has tested the clamps for a roof's loads
    | 'edgeDistance' // bolts nearer to the side of the post than usual for timber
    | 'shim' // gap left under a beam between the corner fittings
    | 'closePiles' // piles that would touch
    | 'vented' // render would have kept water in: cladding over a gap instead
    | 'settles' // walls of timber sink as they dry: openings need room over them
    | 'highSide'; // level of the highest point
  readonly value?: number;
}

export interface Generated {
  readonly items: readonly Item[];
  readonly group: Group;
  readonly notes: readonly Note[];
}

/** Thrown when a specification cannot be built; `code` is worded by the app. */
export class SpecError extends Error {
  readonly code: string;
  readonly value?: number;
  constructor(code: string, value?: number) {
    super(value == null ? code : `${code}: ${value}`);
    this.name = 'SpecError';
    this.code = code;
    if (value != null) this.value = value;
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

  panel(role: Role, material: string, points: readonly Vec3[], holes: readonly (readonly Vec3[])[] = [], thickness?: number): Panel {
    const p: Panel = {
      id: this.id(),
      kind: 'panel',
      group: this.group,
      role,
      material,
      points,
      holes,
      ...(thickness === undefined ? {} : { thickness }),
    };
    this.items.push(p);
    return p;
  }

  part(part: PartId, at: Vec3, turn: Turn, length?: number): Part {
    const p: Part = { id: this.id(), kind: 'part', group: this.group, part, at, turn, ...(length ? { length } : {}) };
    this.items.push(p);
    return p;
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

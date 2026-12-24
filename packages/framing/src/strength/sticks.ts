import {
  crushing,
  saying,
  shakes,
  steel,
  TIMBER,
  type Allowed,
  type Damp,
  type CodeId,
  type Lasts,
  type Ref,
  type Sag,
  type Service,
  type Springy,
} from '@buildkit/norms';
import { shapeOf, type BeamResult, type Loaded } from '@buildkit/physics';
import { isWood, substanceOf, type Material, type StickMaterial } from '../materials/materials';
import type { AirOf } from './damp';
import { most, worstOf, type Check, type CheckKind, type PartVerdict } from './types';

/** What a roof brings: the design load the forces were solved for, and the everyday one that makes sticks sag, kPa. */
export interface Brought {
  readonly q: number;
  readonly service: Service;
  /** Part of the design load that never leaves: wood tires under it. */
  readonly deadShare: number;
}

/** A stick with what a load does to it. */
export interface Piece extends Omit<Loaded, 'kind'> {
  readonly kind: Loaded['kind'] | 'joist' | 'rim';
  readonly mat: StickMaterial;
  /** Only bent by wind on a wall: how it sags is not checked. */
  readonly stiff?: boolean;
  /** Of a floor: how the wood tires under what it carries; left out where that goes by the roofs over it. */
  readonly tires?: { readonly deadShare: number; readonly lasts: Lasts };
  /** Of a floor: how it bends under everyday loads, each with how far it may. */
  readonly serving?: readonly Bends[];
  /** Of a joist that people walk on. */
  readonly springy?: Omit<Springy, 'width' | 'height' | 'e'>;
}
export interface Bends {
  readonly beam: BeamResult;
  limit: (span: number) => number;
  readonly how: string;
  readonly ref: Ref;
  readonly damp?: Damp;
}
/** One stick under every way the load can act; the first is the one that presses. */
export type Cases = readonly Piece[];

const dampOf = ({ damp }: { readonly damp?: Damp }) => (damp ? { damp } : {});

/** Kept from falling over by what lies on them or is nailed to them. */
const HELD: readonly Piece['kind'][] = ['rafter', 'stud', 'joist', 'rim'];

export class StickChecks {
  constructor(
    private readonly code: CodeId,
    private readonly grade: string,
    private readonly roofs: ReadonlyMap<string, Brought>,
    private readonly catalogue: readonly Material[],
    private readonly airOf: AirOf,
  ) {}

  /** All checks of a stick, each under its worst load; null when the code has no values for it. */
  of(cases: Cases, mat = cases[0]!.mat): Check[] | null {
    const worst = new Map<CheckKind, Check>();
    for (const [i, x] of cases.entries()) {
      const checks = this.under(x, mat, i === 0);
      if (!checks) return null;
      for (const c of checks) if (c.use > (worst.get(c.kind)?.use ?? -1)) worst.set(c.kind, c);
    }
    return [...worst.values()];
  }

  private under(x: Piece, mat: StickMaterial, sags: boolean): Check[] | null {
    const code = TIMBER[this.code];
    const metal = steel(this.code);
    const wood = isWood(mat) && !mat.profile;
    if (!wood && substanceOf(mat) !== 'steel') return null;
    const [width, height] = x.turned ? [mat.height, mat.width] : [mat.width, mat.height];
    const s = { width, height, shared: x.shared };
    const from = [...x.from].map((id) => this.roofs.get(id)!);
    const { deadShare, lasts } = x.tires ?? { deadShare: Math.max(...from.map((r) => r.deadShare)), lasts: 'snow' };
    const air = this.airOf(x.id);
    const timber = wood ? code.resist(s, this.grade, deadShare, lasts, air) : null;
    if (wood && !timber) return null;
    const can = timber ?? metal;
    const shape = shapeOf(mat, x.turned);
    const out: Check[] = [];
    const stress = (kind: CheckKind, value: number, a: Allowed, also = 0) =>
      out.push({ kind, use: value / a.value + also, value, allowed: a.value, how: a.how, ref: a.ref, ...dampOf(a) });
    const column = (length: number, any: boolean) =>
      timber
        ? timber.compression(length, any ? Math.min(width, height) : height)
        : metal.compression(length / (any ? shape.rMin : shape.r));
    if (x.pressed > 0 && wood) stress('crushing', (x.pressed * x.mat.width) / mat.width, crushing(this.code, this.grade, air));
    const push = Math.max(0, x.push);
    if (!x.beam) {
      const along = column(x.length, true);
      stress('compression', push / shape.area, along);
      if (x.aside) stress('bending', x.aside / Math.min(shape.W, shapeOf(mat, !x.turned).W), can.bending, push / shape.area / along.value);
      return out;
    }
    const span = Math.max(...x.beam.spans.map((p) => p.span));
    const squeeze = push ? push / shape.area / column(span / x.cos, false).value : 0;
    stress('bending', x.beam.moment / shape.W, can.bending, squeeze);
    stress('shear', (x.beam.shear * x.cos) / (wood ? shape.area / 1.5 : shape.web), can.shear);
    const e = wood ? code.e(s, this.grade, air) : metal.e;
    const soft = wood ? saying(air, Number((e / code.e(s, this.grade)).toFixed(3))) : {};
    if (x.springy && wood) {
      const shake = shakes(this.code, { ...x.springy, width, height, e });
      if (shake) out.push({ kind: 'shake', use: shake.use, value: shake.is, allowed: shake.value, unit: shake.unit, how: shake.how, ref: shake.ref, ...soft }); // prettier-ignore
    }
    if (x.serving) {
      const bent = x.serving.flatMap(({ beam, limit, how, ref, damp }) =>
        beam.spans.map((p): Check => {
          const part = p.bend / (e * shape.I) / p.span;
          return { kind: 'sag', use: part * limit(p.span), value: 1 / part, allowed: limit(p.span), how, ref, ...(damp ? { damp } : soft) };
        }),
      );
      out.push(most(bent, (c) => c.use));
    }
    if (!sags || x.stiff || x.tires) return out;
    // of several roofs, the one with the most everyday load for its design load speaks for all
    const all = from.map((r) => code.sag(s, this.grade, r.service, air).map((c) => ({ c, share: c.load / r.q })));
    const each = all[0]!.map((_, k) => most(all.map((l) => l[k]!), (l) => l.share)); // prettier-ignore
    const down = each.flatMap(({ c, share }: { c: Sag; share: number }) =>
      x.beam!.spans.map((p): Check => {
        // square to a sloped stick the load is cos² of itself, on a length 1/cos longer
        const part = (p.bend * share) / ((wood ? c.e : metal.e) * shape.I) / x.cos / p.span;
        const limit = c.limit(p.span / x.cos);
        return { kind: 'sag', use: part * limit, value: 1 / part, allowed: limit, how: c.how, ref: c.ref, ...dampOf(c) };
      }),
    );
    if (down.length) out.push(most(down, (c) => c.use));
    return out;
  }

  /** Sticks of a kind and a size as one line, by the worst of them; what the code has no values for apart. */
  parts(sticks: readonly Cases[], spacing: number | null): { parts: PartVerdict[]; unknown: Piece[] } {
    const groups = new Map<string, { cases: Cases; checks: Check[]; count: number }>();
    const unknown: Piece[] = [];
    for (const cases of sticks) {
      const x = cases[0]!;
      const checks = this.of(cases);
      if (!checks) {
        unknown.push(x);
        continue;
      }
      const key = `${x.kind} ${x.mat.id}`;
      const old = groups.get(key);
      if (!old || worstOf(checks) > worstOf(old.checks)) groups.set(key, { cases, checks, count: (old?.count ?? 0) + 1 });
      else old.count++;
    }
    const parts = [...groups.values()].map(({ cases, checks, count }): PartVerdict => {
      const x = cases[0]!;
      const use = worstOf(checks);
      const span = x.beam && x.kind !== 'stud' ? Math.max(...x.beam.spans.map((p) => p.length)) / x.cos : x.length;
      const advice = use > 1 ? { better: this.better(cases), ...closer(x, checks, span, spacing) } : {};
      return { kind: x.kind, material: x.mat.id, count, id: x.id, use, checks, span, ...advice };
    });
    return { parts, unknown };
  }

  /** The smallest of the catalogue that would do under the same forces. */
  private better(cases: Cases): string | null {
    const x = cases[0]!;
    const fits = this.catalogue
      .filter(
        (m): m is StickMaterial =>
          m.kind === 'stick' && !m.pile && !m.deck && substanceOf(m) === substanceOf(x.mat) && m.profile?.shape === x.mat.profile?.shape,
      )
      // a tall thin beam falls over; rafters are held by what lies on them
      .filter((m) => {
        if (!isWood(m)) return true;
        if (x.kind === 'batten') return m.width <= 100 && m.height <= 100;
        return m.width >= 38 && (HELD.includes(x.kind) ? m.height >= x.mat.height : m.height <= 3.5 * m.width);
      })
      .sort((a, b) => a.width * a.height - b.width * b.height);
    const enough = fits.find((m) => {
      const checks = this.of(cases, m);
      return checks && worstOf(checks) <= 1;
    });
    return enough?.id ?? null;
  }
}

/** Halving the strip of a rafter halves everything; bending goes with the square of a span, sag with its cube. */
function closer(x: Piece, checks: readonly Check[], span: number, spacing: number | null): { closer?: number } {
  if (x.kind === 'rafter' || x.kind === 'joist') {
    // how springy a floor is does not go by the step alone
    const even = checks.every((c) => c.kind !== 'shake' || c.use <= 1);
    return spacing && even ? { closer: spacing / worstOf(checks) } : {};
  }
  if (x.kind !== 'beam' && x.kind !== 'rim') return {};
  const power: Partial<Record<CheckKind, number>> = { bending: 1 / 2, sag: 1 / 3 };
  return { closer: span / Math.max(1, ...checks.map((c) => c.use ** (power[c.kind] ?? 1))) };
}

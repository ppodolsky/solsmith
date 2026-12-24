import { gradeOf } from '@buildkit/norms';
import type { SpecError } from '../generate/builder';
import { countFixings, fixedJoints, forcesOf } from '../joints';
import { isWood, type Material } from '../materials/materials';
import { itemMass } from '../materials/weight';
import { memberLength } from '../model/geometry';
import type { FramingModel, Item, Member } from '../model/model';
import { takeoff, withFixings } from '../order/takeoff';
import { costOf, type Cost } from '../prices';
import { regulated } from '../strength/regulated';
import { most, tried, type Judged, type Trial } from '../strength';
import type { Problem } from './plan';

export type Find = (id: string) => Material | undefined;

/** A whole design: what it is, whether it holds, and what it comes to. */
export interface Design<C> {
  readonly choice: C;
  readonly items: readonly Item[];
  readonly judged: readonly Judged[];
  readonly cost: Cost;
  /** Empty when all of it holds and nothing is left open. */
  readonly problems: readonly Problem[];
  /** Sticks and piles to put up, kg of them, and m³ of timber to buy. */
  readonly pieces: number;
  readonly mass: number;
  readonly volume: number;
  /** Of the part of it that is nearest to its limit. */
  readonly use: number;
}

/** What is wrong with it, by the verdicts it has a part in; own things that fail first. */
export function problemsOf(judged: readonly Judged[], items: readonly Item[]): Problem[] {
  const own = new Set(items.map((i) => i.id));
  return judged.flatMap(({ v, r }): Problem[] => {
    if (!v || !(r.ids.some((id) => own.has(id)) || v.parts.some((p) => own.has(p.id)))) return [];
    return [
      ...v.parts
        .filter((p) => p.use > 1)
        .map(
          (p) =>
            ({
              code: 'part',
              kind: p.kind,
              check: most(p.checks, (c) => c.use).kind,
              use: p.use,
              span: p.span,
              isOwn: own.has(p.id),
            }) as const,
        ),
      ...v.doubts.map((d) => ({ code: 'doubt', what: d.code }) as const),
    ];
  });
}

/** What no other design would change: the ground is not known, or never thaws, or snow gathers in a valley. */
const OF_THE_SITE: readonly string[] = ['soil', 'permafrost', 'valley'];
/** How much is wrong with a design that another one might do better. */
export const faults = (problems: readonly Problem[]): number =>
  problems.filter((p) => !(p.code === 'doubt' && OF_THE_SITE.includes(p.what))).length;

export const specProblem = (e: SpecError): Problem => ({
  code: 'spec',
  what: e.code,
  ...(e.value === undefined ? {} : { value: e.value }),
});

const tooLong = (items: readonly Item[], ids: readonly string[]): Problem[] => {
  const long = items.filter((i) => i.kind === 'member' && ids.includes(i.id)).map((i) => memberLength(i as Member));
  return long.length ? [{ code: 'long', span: Math.max(...long) }] : [];
};

/** What the search keeps asking about a choice, with what does not change worked out once. */
export class Measure {
  constructor(
    private readonly around: FramingModel,
    private readonly find: Find,
    private readonly catalogue: readonly Material[],
  ) {}

  /** The verdicts with it in its place, and what other sizes would do there. */
  tried(items: readonly Item[]): Trial {
    const model = { ...this.around, items: [...this.around.items, ...items] };
    return tried(model, this.around.site!, this.find, this.catalogue, regulated(model, this.find));
  }

  /** What some items cost without what the joints between them take. */
  price(items: readonly Item[]): Cost {
    return costOf(takeoff({ items, settings: this.around.settings, preset: this.around.preset }, this.find), this.around, this.find);
  }

  /** What sticks of the same lengths, and the same surfaces, came to: they come up again in most designs. */
  private readonly known = new Map<string, number>();
  /** The total of `price`: each material is cut from its own sticks, so it is the sum over them. */
  total(items: readonly Item[]): number {
    const lots = new Map<string, Item[]>();
    for (const i of items) {
      const of = i.kind === 'member' ? i.material : i.kind;
      const lot = lots.get(of);
      if (lot) lot.push(i);
      else lots.set(of, [i]);
    }
    let sum = 0;
    for (const [of, lot] of lots) {
      const key = `${of} ${lot.map((i) => (i.kind === 'member' ? `${memberLength(i).toFixed(1)}+${i.cap ?? ''}` : JSON.stringify(i))).join()}`;
      let total = this.known.get(key);
      if (total === undefined) {
        total = this.price(lot).total;
        this.known.set(key, total);
      }
      sum += total;
    }
    return sum;
  }

  /** All of it: joints too, which have to hold what the verdict found. */
  design<C>(choice: C, items: readonly Item[], judged: readonly Judged[]): Design<C> {
    const { around, find } = this;
    const { code, timber } = around.site!;
    const own = new Set(items.map((i) => i.id));
    const near = { ...around, items: [...around.items, ...items] };
    const joints = fixedJoints(near, find, { code, grade: gradeOf(code, timber) }, forcesOf(judged)).filter(
      ({ joint: j }) => own.has(j.first.id) || (j.second && own.has(j.second.id)),
    );
    const loose = new Set(joints.filter((j) => j.state === 'weak' || j.state === 'short').map((j) => j.joint.kind));
    const bought = takeoff({ items, settings: around.settings, preset: around.preset }, find);
    const all = around.settings.fasteners ? withFixings(bought, countFixings(joints)) : bought;
    const sticks = items.filter((i) => i.kind === 'member');
    const uses = judged.flatMap(({ v }) => v?.parts.filter((p) => own.has(p.id)).map((p) => p.use) ?? []);
    return {
      choice,
      items,
      judged,
      cost: costOf(all, around, find),
      problems: [
        ...problemsOf(judged, items),
        ...tooLong(items, bought.oversize),
        ...[...loose].map((kind) => ({ code: 'joint', kind }) as const),
      ],
      pieces: sticks.length,
      mass: sticks.reduce((s, i) => s + Object.values(itemMass(i, find)).reduce((a, b) => a + b, 0), 0),
      volume: bought.sticks.reduce((s, t) => s + (isWood(t.material) ? t.boughtVolume : 0), 0),
      use: Math.max(0, ...uses),
    };
  }
}

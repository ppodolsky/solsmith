import { gradeOf } from '@buildkit/norms';
import type { SpecError } from '../generate/builder';
import { countFixings, fixedJoints, forcesOf } from '../joints';
import { isWood, type Material } from '../materials/materials';
import { massOf } from '../materials/weight';
import { memberLength } from '../model/geometry';
import type { FramingModel, Item, Member } from '../model/model';
import { takeoff, withFixings } from '../order/takeoff';
import { costOf, type Cost } from '../prices';
import { regulated } from '../strength/regulated';
import { most, triedSafely, type Judged, type PartVerdict, type Trial } from '../strength';
import type { Problem } from './plan';

export type Find = (id: string) => Material | undefined;

/** A whole design: what it is, whether it holds, and what it comes to. */
export interface Design<C> {
  readonly choice: C;
  /** Where it was worked out first, which may be another place than that of the choice. */
  readonly items: readonly Item[];
  readonly judged: readonly Judged[];
  readonly cost: Cost;
  /** Empty when all of it holds and nothing is left open. */
  readonly problems: readonly Problem[];
  /** Sticks and piles to put up, kg of them, and m³ of timber to buy. */
  readonly pieces: number;
  readonly mass: number;
  readonly volume: number;
  /** Of the part of it that is nearest to its limit, at the margin of safety that was asked for: 1 is the limit. */
  readonly use: number;
  /** What it makes others cost who follow it, on top of its own cost: piles under a house. */
  readonly aside: number;
}

/** Whether a part is one of these, or stands too close to one of them. */
const isOf = (own: ReadonlySet<string>, p: PartVerdict) => own.has(p.id) || (!!p.apart && own.has(p.apart.id));

/** What is wrong with it, by the verdicts it has a part in; without those of what is only `along`. */
export function problemsOf(
  { judged, loose }: Pick<Trial, 'judged' | 'loose'>,
  items: readonly Item[],
  along: readonly Item[] = [],
): Problem[] {
  const own = new Set(items.map((i) => i.id));
  const others = new Set(along.map((i) => i.id));
  const failed = (parts: readonly PartVerdict[]) =>
    parts
      .filter((p) => p.use > 1 && (!others.has(p.id) || isOf(own, p)))
      .map(
        (p) =>
          ({
            code: 'part',
            kind: p.kind,
            check: most(p.checks, (c) => c.use).kind,
            use: p.use,
            span: p.span,
            isOwn: isOf(own, p),
          }) as const,
      );
  const verdicts = judged.flatMap(({ v, r }): Problem[] => {
    if (!v || !(r.ids.some((id) => own.has(id)) || v.parts.some((p) => isOf(own, p)))) return [];
    return [...failed(v.parts), ...v.doubts.map((d) => ({ code: 'doubt', what: d.code }) as const)];
  });
  return [...verdicts, ...failed(loose.filter((p) => isOf(own, p)))];
}

/** What no other design would change: the ground is not known, or never thaws, or snow gathers in a valley. */
const OF_THE_SITE: readonly string[] = ['soil', 'permafrost', 'valley'];
/** What nobody can follow is worse than anything that is known to be too weak. */
const DOUBTFUL = 10;
function weigh(p: Problem): number {
  if (p.code === 'doubt') return OF_THE_SITE.includes(p.what) ? 0 : DOUBTFUL;
  return p.code === 'part' && p.isOwn ? p.use : 1;
}
/** How much is wrong with a design that another one might do better: what nearly holds is better than what is far from it. */
export const faults = (problems: readonly Problem[]): number => problems.reduce((sum, p) => sum + weigh(p), 0);

/** Whether all of it stands up; a joint that wants more than its usual screws is said beside that. */
export const holds = ({ problems }: Pick<Design<unknown>, 'problems'>): boolean => problems.every((p) => p.code === 'joint');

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
    /** Margins of safety asked of single things, by ids. */
    private readonly held: ReadonlyMap<string, number> = new Map(),
  ) {}

  /** The verdicts with it in its place, and what other sizes would do there. */
  tried(items: readonly Item[], along: readonly Item[] = []): Trial {
    const model = { ...this.around, items: [...this.around.items, ...items, ...along] };
    return triedSafely(model, this.around.site!, this.find, this.catalogue, regulated(model, this.find), true, this.held);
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
  design<C>(choice: C, items: readonly Item[], trial: Pick<Trial, 'judged' | 'loose'>, along: readonly Item[] = []): Design<C> {
    const { judged, loose } = trial;
    const { around, find } = this;
    const { code, timber } = around.site!;
    const own = new Set(items.map((i) => i.id));
    const near = { ...around, items: [...around.items, ...items, ...along] };
    const joints = fixedJoints(near, find, { code, grade: gradeOf(code, timber) }, forcesOf(judged)).filter(
      ({ joint: j }) => own.has(j.first.id) || (j.second && own.has(j.second.id)),
    );
    const weak = new Set(joints.filter((j) => j.state === 'weak' || j.state === 'short').map((j) => j.joint.kind));
    const bought = takeoff({ items, settings: around.settings, preset: around.preset }, find);
    const all = around.settings.fasteners ? withFixings(bought, countFixings(joints)) : bought;
    const sticks = items.filter((i) => i.kind === 'member');
    const parts = [...judged.flatMap(({ v }) => v?.parts ?? []), ...loose];
    return {
      choice,
      items,
      judged,
      cost: costOf(all, around, find),
      problems: [
        ...problemsOf(trial, items, along),
        ...tooLong(items, bought.oversize),
        ...[...weak].map((kind) => ({ code: 'joint', kind }) as const),
      ],
      pieces: sticks.length,
      mass: sticks.reduce((s, i) => s + massOf(i, find), 0),
      volume: bought.sticks.reduce((s, t) => s + (isWood(t.material) ? t.boughtVolume : 0), 0),
      aside: 0,
      use: Math.max(0, ...parts.filter((p) => isOf(own, p)).map((p) => p.use)),
    };
  }
}

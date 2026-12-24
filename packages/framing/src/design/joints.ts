import { connectorOf } from '../materials/connectors';
import type { Material } from '../materials/materials';
import type { FramingModel } from '../model/model';
import {
  countFixings,
  fixAll,
  jointsBy,
  jointsOf,
  WAYS,
  type Fixed,
  type Fixer,
  type Joint,
  type JointKind,
  type JointSpec,
  type JointSpecs,
} from '../joints';
import { orderLines } from '../order/order';
import { takeoff, withFixings } from '../order/takeoff';
import { MINUTES, NO_WORDS, PRICES, regionOf, sumOf, withPrices } from '../prices';
import { inOwnMoney } from '../prices/usual';
import type { Judged } from '../strength';

/**
 * Every sensible way to make a kind of joint, tried on all joints of that kind there are, and the best
 * of them: first what holds, then what costs least with the work, then what takes fewer pieces when
 * the prices are about the same.
 */
export interface JointWay {
  /** What to save for it: nothing for the usual way. */
  readonly spec: JointSpec;
  readonly by: Fixer;
  readonly joints: readonly Fixed[];
  /** Joints that do not hold with it, or that nobody may count on. */
  readonly bad: number;
  /** Parts and work of all of them; null where nobody has a price. */
  readonly price: number | null;
}
/**
 * Why it is the best: the `only` one that holds; the `cheapest` that does; `simpler`, with fewer pieces for
 * about the same money; it holds a `known` force while no loads are there yet; the table of the `code`;
 * or `none` holds, and it is the closest.
 */
export type WhyBest = 'only' | 'cheapest' | 'simpler' | 'known' | 'code' | 'none';
export interface JointWays {
  readonly kind: JointKind;
  readonly ways: readonly JointWay[];
  readonly now: JointWay;
  readonly best: JointWay;
  readonly why: WhyBest;
  /** Whether changing to it is worth a word: it holds more of them, or costs clearly less. */
  readonly isBetter: boolean;
}

/** Kinds that the checks of roofs and floors find a force for; the rest goes by the tables of nails. */
const FORCED: readonly JointKind[] = ['pile', 'hung', 'cleat', 'side', 'beam', 'rafter', 'tie', 'splice', 'counter', 'batten'];
/** What is about the same money, as a share of it. */
const SAME = 0.05;
/** By which part of the force one way that does not hold has to come closer than another. */
const CLOSER = 0.01;
const BAD: readonly Fixed['state'][] = ['weak', 'short', 'uncounted'];

type Find = (id: string) => Material | undefined;
type Asked = Pick<FramingModel, 'items' | 'joints' | 'site' | 'preset' | 'settings'>;

/** Tries ways on the joints of a model, which are found once. */
export class JointTrial {
  private readonly joints = new Map<JointKind, Joint[]>();
  private readonly by: ReturnType<typeof jointsBy>;
  private readonly nothing: ReturnType<typeof takeoff>;

  constructor(
    private readonly model: Asked,
    private readonly find: Find,
    judged: readonly Judged[] = [],
  ) {
    for (const j of jointsOf(model, find)) if (j.kind !== 'steel') this.joints.set(j.kind, [...(this.joints.get(j.kind) ?? []), j]);
    this.by = jointsBy(model, find, judged);
    this.nothing = takeoff({ items: [], settings: model.settings, preset: model.preset }, find);
  }
  get kinds(): readonly JointKind[] {
    return [...this.joints.keys()];
  }

  /** What some joints take in screws and the like, and the hours for them. */
  private price(joints: readonly Fixed[]): number | null {
    const counts = countFixings(joints);
    if (!counts.length || !inOwnMoney(this.model)) return null;
    const lines = withPrices(orderLines(withFixings(this.nothing, counts), 'en', NO_WORDS), this.model, this.find);
    const { total, missing } = sumOf(lines);
    const minutes = counts.reduce((s, c) => s + c.count * MINUTES[c.what].value.value, 0);
    return missing.length ? null : total + (minutes / 60) * PRICES[regionOf(this.model)].hour.value.value;
  }
  private tried(kind: JointKind, spec: JointSpec): JointWay {
    // batten by batten the force adds up, so they come along with their counter-battens
    const others = kind === 'counter' ? (this.joints.get('batten') ?? []) : [];
    const all = fixAll([...this.joints.get(kind)!, ...others], { ...this.model.joints, [kind]: spec }, this.by.on, this.by.forces);
    const joints = all.filter((f) => f.joint.kind === kind);
    return {
      spec,
      by: spec.by ?? joints[0]!.fixing.by,
      joints,
      bad: joints.filter((f) => BAD.includes(f.state)).length,
      price: this.price(joints),
    };
  }

  /** The ways of a kind; null when there is no joint of it. */
  ways(kind: JointKind): JointWays | null {
    if (!this.joints.get(kind)?.length) return null;
    const said = this.model.joints?.[kind] ?? {};
    const cut = said.cut === undefined ? {} : { cut: said.cut };
    const usual = this.tried(kind, cut);
    const others = WAYS[kind]
      .map((by) => this.tried(kind, { by, ...cut }))
      // one that fits nothing here comes out as the usual way, which has reasons where it takes one thing here and another there
      .filter(
        (w) => made(w) !== made(usual) && !usual.joints.some((f) => f.fixing.by === w.by) && w.joints.some((f) => f.fixing.by === w.by),
      );
    const ways = [usual, ...others.filter((w, i) => others.findIndex((o) => made(o) === made(w)) === i)];
    const now = this.tried(kind, said);
    if (!FORCED.includes(kind)) return { kind, ways, now, best: usual, why: 'code', isBetter: false };
    const [best, why] = bestOf(ways);
    return { kind, ways, now, best, why, isBetter: isWorthIt(best, now) };
  }

  /** The best way for one kind or for all of them, as what to save: the rest stays as it is. */
  best(kinds: readonly JointKind[] = this.kinds): JointSpecs {
    const said = this.model.joints ?? {};
    const better = new Map(
      kinds.flatMap((kind) => {
        const found = this.ways(kind);
        return found?.isBetter ? [[kind, found.best.spec] as const] : [];
      }),
    );
    const saves = (kind: JointKind, spec: JointSpec) =>
      !better.has(kind) || Object.keys(spec).length > 0 || (kind === 'hung' && !!(said.joist ?? said.rim));
    return Object.fromEntries(
      Object.entries({ ...said, ...Object.fromEntries(better) }).filter(([kind, spec]) => saves(kind as JointKind, spec)),
    );
  }
}

const made = ({ joints }: Pick<JointWay, 'joints'>): string =>
  joints.map(({ fixing: f }) => [f.by, f.part, f.d, f.length, f.count, f.every].join()).join(';');
const pieces = (w: JointWay): number => countFixings(w.joints).reduce((s, c) => s + c.count, 0);
/** Joints of which nobody could say what they hold once there is a force. */
const doubts = (w: JointWay): number => w.joints.filter((f) => f.holds === null).length;
/** How much of what is needed the worst joint holds. */
const share = (w: JointWay): number => Math.min(...w.joints.map((f) => (f.force ? (f.holds ?? 0) / f.force : 1)));

function isWorthIt(best: JointWay, now: JointWay): boolean {
  if (best.bad !== now.bad) return best.bad < now.bad;
  if (best.bad > 0) return share(best) > share(now) + CLOSER;
  if (doubts(best) !== doubts(now)) return doubts(best) < doubts(now);
  return best.price !== null && now.price !== null && best.price < now.price * (1 - SAME);
}

function bestOf(ways: readonly JointWay[]): readonly [JointWay, WhyBest] {
  const least = Math.min(...ways.map((w) => w.bad));
  const holding = ways.filter((w) => w.bad === least);
  // none is enough everywhere: what comes closest
  if (least > 0) return [holding.reduce((p, q) => (share(q) > share(p) + CLOSER ? q : p)), 'none'];
  const sure = Math.min(...holding.map(doubts));
  const known = holding.filter((w) => doubts(w) === sure);
  const isForced = ways.some((w) => w.joints.some((f) => f.force));
  // how strong it has to be is not known: money would only choose the weakest
  if (!isForced && known.includes(ways[0]!)) return [ways[0]!, 'known'];
  if (known.length < 2) return [known[0]!, isForced ? 'only' : 'known'];
  const priced = known.filter((w) => w.price !== null);
  if (priced.length < known.length) return [known[0]!, isForced ? 'cheapest' : 'known'];
  const cheapest = Math.min(...priced.map((w) => w.price!));
  const near = priced.filter((w) => w.price! <= cheapest * (1 + SAME) + 1e-9);
  const best = near.reduce((p, q) => (pieces(q) < pieces(p) ? q : p));
  return [best, !isForced ? 'known' : best.price! > cheapest + 1e-9 ? 'simpler' : 'cheapest'];
}

/** The connector a way comes down to, for its name. */
export const partOf = (w: JointWay) => connectorOf(w.joints.find((f) => f.fixing.part)?.fixing.part);

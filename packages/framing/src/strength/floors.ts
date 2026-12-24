import {
  combinationsOf,
  gradeOf,
  neverThaws,
  windFactor,
  type Air,
  type Combination,
  type FloorUse,
  type OwnWeight,
  type Report,
  type Serving,
} from '@buildkit/norms';
import {
  Contacts,
  follow,
  G,
  over as topOf,
  RAD,
  under,
  type Bar,
  type End,
  type Flow,
  type Loaded,
  type Pressed,
  type Put,
} from '@buildkit/physics';
import { isPad, type Material } from '../materials/materials';
import { boundsOf, memberLength } from '../model/geometry';
import { firmGroundOf, groundOf } from '../model/ground';
import type { FramingModel, LoadSite, Panel } from '../model/model';
import { BOTH_WALLS, RUB, UNEVEN } from './assumed';
import { bodiesOf, sticksOf, type Find, type Stick } from './bodies';
import type { AirOf } from './damp';
import { terraceParts } from './terraces';
import { needsOf } from './needs';
import { needsOfPads, standsFree, withLimits } from './pads';
import { nextTo, type PileLoad } from './piles';
import type { Regulated } from './regulated';
import { solidPart, solidsOf, solidWall } from './solid';
import { alongWall, comesTo, standingOn, throughWall, type Standing } from './stand';
import { StickChecks, type Bends, type Cases, type Piece } from './sticks';
import { alike, asking, frostAt, judgePads, judgePiles, marginOf, soilOf, stressName, wantsOf, worstUse, type Uses } from './supports';
import type { Doubt, Force, PartKind, Verdict } from './types';
import { isSolid, studs, wallLines } from './walls';

/**
 * Whether floors and ceilings hold, with everything that comes down on what carries them: the roof goes
 * through the walls to the rims, and with the floor and the walls themselves to the piles. How much of
 * each acts at once is for the code to say (`combinationsOf`), and every such case is followed.
 */
type Model = Pick<FramingModel, 'items' | 'land'>;

/** A regulated surface with what acts on it. */
export interface Surfaced {
  readonly r: Regulated;
  readonly report: Report;
}
const isRoof = ({ r }: Surfaced) => r.subject === 'roof' || r.subject === 'canopy';
const loadOf = ({ report }: Surfaced, kind: Report['loads'][number]['kind']) =>
  Math.abs(report.loads.find((l) => l.kind === kind)?.value ?? 0);
/** Under the sky: snow comes to it as well, but not together with people. */
const isTerrace = ({ r }: Surfaced) => r.surface.use === 'terrace';
const isKnown = ({ report }: Surfaced) => ['down', 'up'].every((k) => report.designs.some((d) => d.kind === k));

/** kN from the side: what of the wind on a roof is level, and a little for rubbing along it. */
export function pushOf({ r, report }: Surfaced, factor: number): number {
  const slope = r.surface.slope * RAD;
  const level = (Math.sin(slope) + RUB) / Math.cos(slope);
  return factor * Math.max(loadOf({ r, report }, 'windDown'), loadOf({ r, report }, 'windUp')) * r.plan * level;
}

/** What floors, and all that stands on them, do to what a roof stands on as well. */
export interface Shared {
  cases: (id: string) => Cases;
  pile: (id: string) => Pick<PileLoad, 'down' | 'up' | 'rests'> | undefined;
  /** Whether a wall stands on a floor, by an id of what is on top of it. */
  carries: (top: string) => boolean;
}

interface Where {
  readonly model: Model;
  readonly site: LoadSite;
  readonly find: Find;
  readonly catalogue: readonly Material[];
  /** Wind on the walls of the building, kPa, safety factors included. */
  readonly wallWind: number;
  readonly airOf: AirOf;
}

/** What one kPa on a surface, or one N of a wall, brings through walls: to floors, and on top of the walls. */
interface Through {
  readonly puts: readonly Put[];
  readonly tops: readonly End[];
}
/** Floors that share something, with all that their load comes to. */
interface Together {
  readonly floors: Surfaced[];
  readonly ids: Set<string>;
  readonly flows: Flow[];
}

interface Served {
  readonly s: Serving;
  readonly at: ReadonlyMap<string, Loaded>;
}

/** A floor is at most so much larger than what its joists span. */
const OVER_RIMS = 1.15;
const MOST_STOREYS = 4;
/** mm between a slab and the ground that is only a dent in it. */
const FLOATS = 20;
const LIFTS = 0.005; // kN: less is nothing
/** A floor higher than this over the ground does not lie on a foundation that is only not drawn, mm. */
const NEAR_GROUND = 1500;

export class Floors implements Shared {
  private readonly floors: readonly Surfaced[];
  private readonly roofs: readonly Surfaced[];
  private readonly contacts: Contacts;
  private readonly strips: ReadonlySet<string>;
  private readonly walls: readonly Standing[];
  private readonly sticks: ReadonlyMap<string, Stick>;
  private readonly groups: readonly Together[];
  private readonly throughs: ReadonlyMap<Surfaced | Standing, Through>;
  /** Roofs that stand on something of a floor without a wall between. */
  private readonly direct: readonly Surfaced[];
  private readonly margin: number;
  private readonly by: ReturnType<typeof combinationsOf>;
  private readonly pressing: readonly { readonly c: Combination; readonly flow: Flow; readonly at: ReadonlyMap<string, Loaded> }[];
  /** Everyday loads, by how much wood creeps under them: most of it is dry. */
  private readonly serving = new Map<readonly Serving[], readonly Served[]>();
  private readonly lifting: Flow;
  private readonly resting: Flow;
  private readonly alone: ReadonlyMap<string, Loaded>;
  /** What joists end at. */
  private readonly rims: ReadonlySet<string>;

  /** Null when there is no floor on joists, or snow and wind on a roof over it are not known yet. */
  static of(all: readonly Surfaced[], on: Where): Floors | null {
    const has = all.some((x) => x.r.subject === 'floor' && x.r.bearers.length > 0);
    return has && all.filter(isRoof).every(isKnown) ? new Floors(all, on) : null;
  }

  private constructor(
    all: readonly Surfaced[],
    private readonly on: Where,
  ) {
    const { model, site, find } = on;
    this.margin = marginOf(site);
    this.by = combinationsOf(site.code);
    this.floors = all.filter((x) => x.r.subject === 'floor' && x.r.bearers.length > 0);
    this.roofs = all.filter(isRoof);
    this.sticks = new Map(sticksOf(model, find).map((s) => [s.m.id, s]));
    const loose = new Contacts(bodiesOf(model, find, { strips: new Set() }));
    this.walls = standingOn(model, find, loose);
    this.strips = this.stripsUnder(loose);
    this.contacts = this.strips.size ? new Contacts(bodiesOf(model, find, { strips: this.strips })) : loose;

    const one = (x: Surfaced) => follow(this.contacts, [this.pressed(x, 1)]);
    const flows = new Map([...this.floors, ...this.roofs].map((x) => [x, one(x)]));
    this.groups = together(this.floors, (x) => flows.get(x)!);
    const reached = (id: string) => this.groups.some((g) => g.ids.has(id));
    this.direct = this.roofs.filter((x) => idsOf(flows.get(x)!).some(reached));
    this.throughs = new Map<Surfaced | Standing, Through>([
      ...[...flows].map(([x, flow]) => [x, this.goesThrough(flow, x.r.id)] as const),
      ...this.walls.map((w) => [w, this.goesThrough(null, w.foot.id, w)] as const),
    ]);

    const grain = site.code === 'eu' ? 30 : 0; // the Eurocode lets the grain past a support help, 6.1.5
    const at = (flow: Flow) => new Map(flow.sticks.map((s) => [s.id, s]));
    this.pressing = this.by.strength.map((c) => {
      const flow = this.flow((x) => this.presses(x, c), c.dead, grain);
      return { c, flow, at: at(flow) };
    });
    this.rims = this.rimsIn(this.pressing[0]!.flow);
    const { dead, wind } = this.by.lifting;
    this.lifting = this.flow((x) => dead * sum(x) - (isRoof(x) ? wind * loadOf(x, 'windUp') * x.report.uneven : 0), (w) => dead * total(w)); // prettier-ignore
    this.resting = this.flow((x) => 0.9 * sum(x), (w) => 0.9 * total(w)); // prettier-ignore
    const [first] = this.by.strength;
    this.alone = at(this.flow((x) => first!.dead(x.r.surface.weight), first!.dead));
  }

  // ---- how the load goes

  private pressed({ r }: Surfaced, q: number): Pressed {
    const plain = { id: r.id, bearers: r.bearers, spacing: r.spacing };
    if (r.subject !== 'floor') return { ...plain, q };
    // joists end at the rims, and what is over those has to come down as well
    const borne = r.bearers.reduce((s, b) => s + (b.width * (this.sticks.get(b.id) ? memberLength(this.sticks.get(b.id)!.m) : 0)) / 1e6, 0);
    return { ...plain, q: q * Math.min(OVER_RIMS, Math.max(1, r.plan / borne)), walkedOn: true };
  }
  /** kPa of plan that press on a surface when all acts together as `c` says. */
  private presses(x: Surfaced, c: Combination): number {
    const dead = c.dead(x.r.surface.weight);
    if (!isRoof(x)) return dead + Math.max(c.live(x.r.surface.use) * loadOf(x, 'live'), isTerrace(x) ? c.snow * snowOn(x) : 0);
    return dead + Math.max(c.snow * snowOn(x), c.repair * loadOf(x, 'live')) + c.wind * loadOf(x, 'windDown') * x.report.uneven;
  }

  /**
   * Rims with nothing under them lie on a foundation that is not drawn, and so do the joists right
   * under walls: it goes round the house.
   */
  private stripsUnder(contacts: Contacts): ReadonlySet<string> {
    const strips = new Set<string>();
    const ground = contacts.bodies.ground;
    const lies = (b: Bar) => contacts.bed(b) !== null || contacts.below(b).some((c) => !c.hung);
    for (const { r } of this.floors) {
      // what the joists of a terrace end at is a header, or a beam on its own piles
      if (r.surface.use === 'terrace') continue;
      const joists = r.bearers.flatMap((b) => contacts.bar(b.id) ?? []);
      const rims = [...new Set(joists.flatMap((b) => contacts.below(b).flatMap(({ rest, hung }) => (hung && rest.on === 'bar' ? contacts.beside(rest.bar) : []))))]; // prettier-ignore
      if (!rims.length || rims.some((b) => lies(b) || under(b, 0) - ground(b.at.x, b.at.y) > NEAR_GROUND)) continue;
      const walled = new Set(this.walls.flatMap((w) => w.places.flatMap((p) => (p.on.length === 1 ? [p.on[0]!.id] : []))));
      for (const b of [...rims, ...joists.filter((j) => walled.has(j.id) && !lies(j))]) strips.add(b.id);
    }
    return strips;
  }

  /** What comes to walls goes down to what they stand on, storey after storey. */
  private goesThrough(first: Flow | null, id: string, own?: Standing): Through {
    const [puts, tops]: [Put[], End[]] = [[], []];
    const from = new Set([id]);
    const seated = (list: ReturnType<typeof throughWall>) =>
      list.map(({ seat, force }): Put => ({ id: seat.id, at: seat.at, force, from }));
    let next = own ? seated(alongWall(own, 1)) : [];
    for (let i = 0; i < MOST_STOREYS; i++) {
      puts.push(...next);
      const flow = i || !first ? follow(this.contacts, [], 0, next) : first;
      tops.push(...flow.ends.filter((e) => e.on === 'wall').map((e) => ({ ...e, from })));
      const comes = comesTo(this.walls, this.contacts, flow);
      if (!comes.length) break;
      next = comes.flatMap(({ w, at, force }) => seated(at === null ? alongWall(w, force) : throughWall(w, at, force)));
    }
    return { puts, tops };
  }

  /** All floors with everything over them: `q` presses on a surface, kPa, and `w` makes a design load of a weight. */
  private flow(q: (x: Surfaced) => number, w: (weight: OwnWeight) => number, grain = 0): Flow {
    const { margin } = this;
    const puts = new Map<string, { id: string; at: number; force: number; from: Set<string> }>();
    for (const [x, { puts: own }] of this.throughs) {
      const size = margin * ('foot' in x ? 1000 * w(x.weight) : q(x));
      for (const p of own) {
        const key = `${p.id} ${Math.round(p.at)}`;
        const sum = puts.get(key) ?? { id: p.id, at: p.at, force: 0, from: new Set() };
        sum.force += p.force * size;
        p.from.forEach((f) => sum.from.add(f));
        puts.set(key, sum);
      }
    }
    return follow(this.contacts, [...this.floors, ...this.direct].map((x) => this.pressed(x, margin * q(x))), grain, [...puts.values()]); // prettier-ignore
  }

  private served(air: Air): readonly Served[] {
    const { serving } = combinationsOf(this.on.site.code, air);
    const old = this.serving.get(serving);
    if (old) return old;
    const q = (s: Serving, x: Surfaced) => s.dead * sum(x) + onIt(s, x);
    const made = serving.map((s): Served => {
      const flow = this.flow((x) => q(s, x), (w) => s.dead * total(w)); // prettier-ignore
      return { s, at: new Map(flow.sticks.map((x) => [x.id, x])) };
    });
    this.serving.set(serving, made);
    return made;
  }

  // ---- what that does to one stick and to one pile

  private readonly made = new Map<string, Cases>();
  /** A stick under everything that presses on it, in every way it can act together. */
  cases(id: string): Cases {
    const old = this.made.get(id);
    if (old) return old;
    const cases = this.piecesOf(id);
    this.made.set(id, cases);
    return cases;
  }
  private piecesOf(id: string): Cases {
    const own = this.sticks.get(id);
    if (!own || !this.groups.some((g) => g.ids.has(id))) return [];
    const { alone } = this.by;
    const floors = this.floors.filter(({ r }) => r.bearers.some((b) => b.id === id));
    const [over] = floors;
    const rim = !over && this.rims.has(id);
    const shared = !!over && over.r.bearers.length >= 3 && (over.r.spacing ?? Infinity) <= 610;
    const dead = this.alone.get(id);
    return this.pressing.flatMap(({ c, at }, i): Piece[] => {
      const x = at.get(id);
      if (!x) return [];
      const kind = over ? 'joist' : rim ? 'rim' : x.kind;
      const tires = { deadShare: shareOf(dead, x) * alone, lasts: this.lasts(x.from, c) };
      const base: Piece = { ...x, kind, shared: shared || x.shared, mat: own.mat, tires };
      return [i ? base : { ...base, ...this.everyday(id, over) }];
    });
  }
  private lasts(from: ReadonlySet<string>, { lasts }: Combination): Combination['lasts'] {
    const uses = this.usesOf(from);
    return lasts === 'live' && uses.length > 0 && uses.every((u) => u === 'attic') ? 'stored' : lasts;
  }
  private usesOf = (from: ReadonlySet<string>): readonly FloorUse[] =>
    this.floors.flatMap(({ r }) => (from.has(r.id) ? [r.surface.use] : []));

  /** How it sags, and how springy it is under feet. */
  private everyday(id: string, floor: Surfaced | undefined): Pick<Piece, 'serving' | 'springy'> {
    const air = this.on.airOf(id);
    const serving = this.served(air).flatMap(({ s, at }): Bends[] => {
      const x = at.get(id);
      if (!x?.beam) return [];
      const uses = this.usesOf(x.from);
      const how = floor
        ? sumOf(
            [s.dead, sum(floor)],
            isTerrace(floor) && s.snow * snowOn(floor) > s.live('terrace') * loadOf(floor, 'live')
              ? [s.snow, snowOn(floor)]
              : [s.live(floor.r.surface.use), loadOf(floor, 'live')],
          )
        : '';
      return [{ beam: x.beam, limit: (span) => s.limit(span, uses), how, ref: s.ref, ...(s.damp && { damp: { ...s.damp, air } }) }];
    });
    const x = this.pressing[0]?.at.get(id);
    if (!floor || !x?.beam || isTerrace(floor)) return serving.length ? { serving } : {};
    const { r } = floor;
    const span = Math.max(...x.beam.spans.map((p) => p.span));
    const springy = { span, apart: r.bearers.find((b) => b.id === id)!.width, boards: this.boardsOn(r), use: r.surface.use, dead: sum(floor), live: loadOf(floor, 'live') }; // prettier-ignore
    return { serving, springy };
  }
  private boardsOn({ ids }: Regulated): number {
    const own = new Set(ids);
    const thick = this.on.model.items.flatMap((i) => {
      const m = i.kind === 'panel' && own.has(i.id) ? this.on.find(i.material) : undefined;
      return m?.kind === 'sheet' ? [m.thickness] : [];
    });
    return Math.max(0, ...thick);
  }
  /** What joists end at. */
  private rimsIn(flow: Flow): ReadonlySet<string> {
    return new Set(
      flow.meetings.flatMap((m) => {
        const bar = m.hung && m.on === 'bar' ? this.contacts.bar(m.lower) : undefined;
        return bar ? this.contacts.beside(bar).map((b) => b.id) : [];
      }),
    );
  }

  /** kN where the load leaves the sticks. */
  private end(id: string, on: End['on']): Force & { readonly rests: number } {
    const of = (f: Flow) => (f.ends.find((e) => e.id === id && e.on === on)?.force ?? 0) / 1000;
    const down = Math.max(0, ...this.pressing.map((p) => of(p.flow)));
    return { down, up: Math.max(0, -of(this.lifting)), rests: of(this.resting) };
  }
  pile(id: string) {
    return this.groups.some((g) => g.ids.has(id)) && this.pressing[0]!.flow.ends.some((e) => e.on === 'pile' && e.id === id)
      ? this.end(id, 'pile')
      : undefined;
  }
  carries(top: string): boolean {
    return this.walls.some((w) => w.tops.has(top));
  }

  // ---- the verdict

  /** The verdicts by the first of the floors they are about, and which others each of them covers. */
  verdicts(uses: Uses): Map<Regulated, { readonly v: Verdict; readonly also: readonly Regulated[] }> {
    return new Map(this.groups.map((g) => [g.floors[0]!.r, { v: this.verdict(g, uses), also: g.floors.slice(1).map((x) => x.r) }]));
  }

  private verdict(g: Together, uses: Uses): Verdict {
    const { model, site, catalogue } = this.on;
    const { margin, contacts } = this;
    const { code } = site;
    const doubts = new Map<Doubt, Set<string>>();
    const doubt = (kind: Doubt, id = '') => doubts.set(kind, (doubts.get(kind) ?? new Set()).add(id));
    g.flows.forEach((f) => f.unclear.forEach((d) => doubt(d.code, d.id)));

    // ---- sticks, and the walls that a ceiling hangs on
    const grade = gradeOf(code, site.timber);
    const checks = new StickChecks(code, grade, new Map(), catalogue, this.on.airOf);
    const own = [...g.ids].map((id) => this.cases(id)).filter((c) => c.length);
    const { sticks: upright, parts: solids, doubts: unseen } = this.wallsUnder(g, grade);
    unseen.forEach((d) => doubt(d.code, d.id));
    const sticks = [...own, ...upright];
    const { parts, unknown } = checks.parts(sticks, g.floors[0]!.r.spacing);
    unknown.forEach((x) => doubt('material', x.id));
    for (const cases of sticks)
      uses.add(cases[0]!.id, {
        of: (mat, _, alone) => worstUse(checks.of(cases, mat), alone),
        load: cases.map((x) => stressName(x, this.on.airOf)).join(' / '),
      });
    parts.push(...solids);
    const decks = g.floors.filter(isTerrace);
    const onDecks = decks.length ? terraceParts(decks, { model, site, find: this.on.find, grade, margin, airOf: this.on.airOf }) : null;
    if (onDecks) parts.push(...onDecks.parts);

    // ---- what it stands on
    const ends = [...new Map(g.flows.flatMap((f) => f.ends).map((e) => [`${e.on} ${e.id}`, e])).values()];
    const at = (on: End['on']) => ends.filter((e) => e.on === on).map((e) => ({ id: e.id, ...this.end(e.id, on) }));
    const standing = this.pilesOf(at('pile'));
    const [pads, piles] = [standing.filter((p) => isPad(p.mat)), standing.filter((p) => !isPad(p.mat))];
    const [feet, boxes, strips] = [at('ground'), at('box'), at('strip')];
    const soil = soilOf(site);
    const frost = soil ? frostAt(site) : null;
    const sideways = this.sideways(g);
    const posts = piles.length + feet.length;
    const side = piles.length ? (sideways / posts) * (posts > 1 ? UNEVEN : 1) : 0;
    const inSoil =
      soil &&
      judgePiles(piles, { code, soil, water: site.water, frost, side, margin, nextTo: nextTo(model, this.on.find) }, catalogue, uses);
    if (inSoil) parts.push(...inSoil.parts);
    // slabs hold nothing down: what the wind lifts is not for them
    const onPads =
      soil && pads.every((p) => p.up < LIFTS)
        ? judgePads(pads, { code, soil, margin, sticks: [...this.sticks.values()] }, catalogue, uses)
        : null;
    if (pads.length)
      parts.push(
        ...withLimits(
          onPads?.parts ?? [],
          standsFree(
            code,
            decks.map((x) => x.r),
            this.sticks,
          ),
          pads,
        ),
      );
    const level = groundOf(model);
    for (const { m } of pads) if (Math.min(m.start.z, m.end.z) > level(m.start.x, m.start.y) + FLOATS) doubt('floats', m.id);
    const stands = standing.length > 0 || feet.length > 0 || strips.length > 0;
    if (site.soil === 'bad' && stands) doubt('soil');
    if (site.frost == null && stands && neverThaws(code, site.place)) doubt('permafrost');

    // ---- what the model does not show, and what only others can tell
    const perMetre = strips.map((s) => ({ s, run: (contacts.bar(s.id)?.run ?? 1000) / 1000 }));
    const strip = perMetre.length
      ? { down: Math.max(...perMetre.map(({ s, run }) => s.down / run)), up: Math.max(...perMetre.map(({ s, run }) => s.up / run)), run: 1, weight: 0 } // prettier-ignore
      : null;
    const joined = (of: (m: Flow['meetings'][number]) => boolean): Force | null => {
      const force = (f: Flow) => f.meetings.filter((m) => g.ids.has(m.upper) && of(m)).map((m) => m.force / 1000);
      const down = this.pressing.flatMap((p) => force(p.flow));
      return down.length ? { down: Math.max(0, ...down), up: Math.max(0, ...force(this.lifting).map((v) => -v)) } : null;
    };
    const needs = needsOf(
      {
        ...{ rafter: null, tie: null, batten: null, sheet: null, boxes: [], footed: [] },
        hung: joined((m) => !!m.hung && m.on === 'bar'),
        sides: this.sidesOf(g),
        beam: joined((m) => !m.hung && m.on === 'post'),
        strapped: Math.min(100, ...[...g.ids].flatMap((id) => (this.rims.has(id) ? [this.sticks.get(id)!.mat.width] : []))),
        sideways,
        onPosts: sideways > 0 && sticks.some(([x]) => x!.kind === 'post'),
        feet,
        onSlab: at('slab'),
        walls: strip,
      },
      model,
      { code, grade, soil, frost, cargo: 0, margin },
    );
    if (onDecks) needs.push(...onDecks.needs);
    if (pads.length) needs.push(...needsOfPads(site, frost));
    const asks = asking([
      ['pile', piles.filter((p) => !inSoil?.checked.has(p.m.id))],
      ['pad', onPads ? [] : pads],
      ...(soil
        ? []
        : ([
            ['ground', feet],
            ['wall', strip ? [strip] : []],
          ] as const)),
      ['box', boxes],
    ]);
    const inSoilToo = piles.some((p) => p.mat.pile?.helix) || feet.length > 0 || strips.length > 0;
    const wants = wantsOf(site, inSoilToo || pads.length > 0, inSoilToo);
    parts.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || b.use - a.use);
    return {
      state: parts.some((p) => p.use > 1) ? 'no' : doubts.size ? 'unclear' : 'go',
      parts,
      doubts: [...doubts].map(([c, ids]) => ({ code: c, ids: [...ids].filter(Boolean) })),
      needs,
      asks,
      pileUp: piles.length ? Math.max(...piles.map((p) => p.up)) : null,
      wants,
    };
  }

  /** The worst beam at the side of a post, with all its boards; null when there are none. */
  private sidesOf(g: Together): Force | null {
    const each = (f: Flow) => {
      const by = new Map<string, number>();
      for (const m of f.meetings) {
        const bar = m.hung && m.on === 'post' && g.ids.has(m.upper) ? this.contacts.bar(m.upper) : undefined;
        if (!bar) continue;
        const [first] = this.contacts.beside(bar).map((b) => b.id).sort(); // prettier-ignore
        by.set(`${m.lower} ${first}`, (by.get(`${m.lower} ${first}`) ?? 0) + m.force / 1000);
      }
      return [...by.values()];
    };
    const down = this.pressing.flatMap((p) => each(p.flow));
    return down.length ? { down: Math.max(0, ...down), up: Math.max(0, ...each(this.lifting).map((v) => -v)) } : null;
  }

  /** Studs, or solid walls, under a ceiling: with the roof, the wind on them and what else comes down there. */
  private wallsUnder(g: Together, grade: string) {
    const { model, site, find, wallWind } = this.on;
    const { margin } = this;
    const mine = new Set(g.floors.map((x) => x.r.id));
    const tops = new Map<string, { on: 'wall'; id: string; from: Set<string>; force: number[] }>();
    for (const [x, { tops: ends }] of this.throughs)
      for (const e of ends) {
        const top = tops.get(e.id) ?? { on: 'wall', id: e.id, from: new Set(), force: this.pressing.map(() => 0) };
        this.pressing.forEach(({ c }, i) => (top.force[i]! += e.force * margin * ('foot' in x ? 1000 * c.dead(x.weight) : this.presses(x, c)))); // prettier-ignore
        e.from.forEach((f) => top.from.add(f));
        tops.set(e.id, top);
      }
    const all = [...tops.values()];
    const cases = this.pressing.map((_, i) => all.map((t): End => ({ id: t.id, on: t.on, from: t.from, force: t.force[i]! })));
    const lines = all.length ? wallLines(model, find, cases).filter((l) => [...mine].some((id) => l.from.has(id))) : [];
    const [firm, framed] = [lines.filter(isSolid), lines.filter((l) => !isSolid(l))];
    const factor = windFactor(site.code);
    const each = this.pressing.map(({ c }, i) => {
      const one = framed.map((l) => ({ ...l, force: [l.force[i]!] }));
      const found = studs(model, find, one, (c.wind / factor) * wallWind * margin);
      const tires = { deadShare: 0.5, lasts: c.wind > 0 ? ('wind' as const) : c.lasts };
      return { doubts: found.doubts, sticks: found.sticks.map(([x]): Piece => ({ ...x!, tires })) };
    });
    const known = firm.length ? solidsOf(model, find) : [];
    const solids = firm.map(
      (l) =>
      solidPart(solidWall(known, l.plates[0]!), find, { code: site.code, grade, down: Math.max(0, ...l.force) / 1000, sideways: 0, margin, airOf: this.on.airOf }), // prettier-ignore
    );
    return {
      sticks: (each[0]?.sticks ?? []).map((_, k) => each.map((e) => e.sticks[k]!)),
      parts: alike(solids),
      doubts: each[0]?.doubts ?? [],
    };
  }

  /** kN that push all of it from the side: the wind on the walls over it, and on the roof. */
  private sideways(g: Together): number {
    const { site, wallWind } = this.on;
    const over = this.walls.filter((w) => w.places.some((p) => p.on.some((s) => g.ids.has(s.id))));
    const roofs = this.roofs.filter((x) => this.direct.includes(x) || this.throughs.get(x)!.puts.some((p) => g.ids.has(p.id)));
    const above = roofs.reduce((s, x) => s + pushOf(x, windFactor(site.code) * this.margin), 0);
    if (!over.length) return above;
    const bars = over.flatMap((w) => [w.foot, ...[...w.tops].flatMap((id) => this.contacts.bar(id) ?? [])]);
    const at = (['x', 'y'] as const).map((k) => bars.flatMap((b) => [b.at[k], b.at[k] + b.dir[k] * b.run]));
    const across = Math.max(...at.map((v) => Math.max(...v) - Math.min(...v)));
    const height = Math.max(...bars.map((b) => topOf(b, 0))) - Math.min(...bars.map((b) => under(b, 0)));
    return above + (BOTH_WALLS * wallWind * this.margin * across * height) / 1e6;
  }

  private pilesOf(ends: readonly (Force & { readonly id: string; readonly rests: number })[]): PileLoad[] {
    const ground = firmGroundOf(this.on.model);
    const { standing } = this.pressing[0]!.flow;
    return ends.flatMap((e): PileLoad[] => {
      const own = this.sticks.get(e.id);
      return own ? [{ ...own, ...e, weight: ((standing.get(e.id) ?? 0) * G) / 1000, ground: ground(own.m.start.x, own.m.start.y) }] : [];
    });
  }
}

const ORDER: readonly PartKind[] = ['board', 'joist', 'rim', 'beam', 'post', 'rail', 'step', 'stud', 'wall', 'box', 'pile', 'pad'];
/** kPa of what comes and goes, on everyday days. */
function onIt(s: Serving, x: Surfaced): number {
  if (isRoof(x)) return s.snow * snowOn(x);
  return Math.max(s.live(x.r.surface.use) * loadOf(x, 'live'), isTerrace(x) ? s.snow * snowOn(x) : 0);
}
const total = (w: OwnWeight) => w.steel + w.wood + w.other;
const sum = (x: Surfaced) => total(x.r.surface.weight);
const snowOn = (x: Surfaced) => Math.max(loadOf(x, 'snow'), loadOf(x, 'drift'));
const idsOf = (f: Flow): readonly string[] => [...f.sticks.map((s) => s.id), ...f.ends.flatMap((e) => (e.on === 'wall' ? [] : [e.id]))];

/** Factors with their loads, kPa, those that act. */
const sumOf = (...parts: readonly (readonly [factor: number, load: number])[]) =>
  parts.flatMap(([f, q]) => (f * q ? [`${round(f)} × ${round(q)}`] : [])).join(' + ');
const round = (v: number) => String(Number(v.toFixed(2)));

/** The part of what bends or presses a stick that never leaves. */
function shareOf(dead: Loaded | undefined, all: Loaded): number {
  const [part, whole] = all.beam ? [dead?.beam?.moment ?? 0, all.beam.moment] : [dead?.push ?? 0, all.push];
  return whole > 0 ? Math.min(1, Math.max(0, part / whole)) : 1;
}

/** Floors that come down on the same things have one verdict. */
function together(floors: readonly Surfaced[], flowOf: (x: Surfaced) => Flow): Together[] {
  const groups: Together[] = [];
  for (const x of floors) {
    const flow = flowOf(x);
    const next: Together = { floors: [x], ids: new Set(idsOf(flow)), flows: [flow] };
    for (const g of groups.filter((o) => [...next.ids].some((id) => o.ids.has(id)))) {
      next.floors.unshift(...g.floors);
      next.flows.push(...g.flows);
      g.ids.forEach((id) => next.ids.add(id));
      groups.splice(groups.indexOf(g), 1);
    }
    groups.push(next);
  }
  return groups;
}

/** A floor without joists that lies on concrete: there is nothing of it to check. */
export function isOnSlab(model: Model, { ids }: Regulated): boolean {
  const own = new Set(ids);
  const panels = model.items.filter((i): i is Panel => i.kind === 'panel');
  const floor = boundsOf(panels.filter((p) => own.has(p.id)).flatMap((p) => p.points));
  return (
    !!floor &&
    panels.some((p) => {
      const b = boundsOf(p.points)!;
      const [x, y] = [(floor.min.x + floor.max.x) / 2, (floor.min.y + floor.max.y) / 2];
      const inside = x > b.min.x && x < b.max.x && y > b.min.y && y < b.max.y;
      return p.role === 'slab' && b.max.z - b.min.z < 100 && inside && b.min.z < floor.max.z && b.min.z > floor.min.z - 700;
    })
  );
}

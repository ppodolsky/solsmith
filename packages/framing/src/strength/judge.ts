import { frostDepth, gradeOf, ISO1496, loadsOn, neverThaws, windFactor, type Report } from '@buildkit/norms';
import { Contacts, type Bar, follow, G, RAD, type Flow, type KnownSoil, type Loaded, type Pressed } from '@buildkit/physics';
import { firmGroundOf } from '../model/ground';
import { containerKind } from '../materials/iso-container';
import type { Material, StickMaterial } from '../materials/materials';
import type { Box, FramingModel, LoadSite } from '../model/model';
import { regulated, type Regulated } from './regulated';
import { RUB, UNEVEN } from './assumed';
import { bodiesOf, sticksOf, type Find, type Stick } from './bodies';
import { cornerPiles, type OnBox } from './corners';
import { containerPart, needsOf } from './needs';
import { checkPile, type PileLoad, type PileSite } from './piles';
import { StickChecks, type Brought, type Cases as Stressed, type Piece } from './sticks';
import { most, worstOf, type Ask, type Check, type Doubt, type Force, type PartKind, type PartVerdict, type Verdict } from './types';
import { isSolid, racking, solids, studs, wallLines } from './walls';

type Model = Pick<FramingModel, 'items' | 'land'>;

export interface Judged {
  readonly r: Regulated;
  readonly report: Report;
  /** Null for what gets no verdict, and until snow and wind are known. */
  readonly v: Verdict | null;
  /** Its verdict is with that of a roof: walls under it, or another roof on the same posts. */
  readonly withRoof: boolean;
}

interface Roof {
  readonly r: Regulated;
  readonly report: Report;
}

/** Depth of frost for the pile and footing checks, m: what the user typed, else that of the town; null when neither is known. */
export const frostAt = (site: LoadSite): number | null =>
  site.soil === 'gravel' ? 0 : (site.frost ?? (site.soil ? (frostDepth(site.code, site.place, site.soil)?.depth ?? null) : null));

/** Every regulated surface with its loads, and for roofs whether what carries them holds. */
export const judge = (
  model: Model,
  site: LoadSite,
  find: Find,
  catalogue: readonly Material[],
  surfaces: readonly Regulated[] = regulated(model, find),
): Judged[] => tried(model, site, find, catalogue, surfaces).judged;

/** A verdict, and what would become of it with other sizes in the same places. */
export interface Trial {
  readonly judged: Judged[];
  /** Piles under containers without a roof, which no verdict of a roof has. */
  readonly loose: readonly PartVerdict[];
  /**
   * How much of its strength a stick or a pile would use under the forces there are now if it were of
   * another material, and a pile of another length, mm; 1 is the limit. Null where the code has no
   * values for it, undefined where no load comes to it. `alone`: by itself, without how hard it
   * presses on what it lies on, which goes by the size of both.
   */
  use(id: string, mat: StickMaterial, length?: number, alone?: boolean): number | null | undefined;
  /** Of some sticks or piles, one for each way that they are loaded: most are alike. */
  distinct(ids: readonly string[]): readonly string[];
}
interface Use {
  readonly of: (mat: StickMaterial, length?: number, alone?: boolean) => number | null;
  /** The same for all that bear the same. */
  readonly load: string;
}
/** Numbers as a name, near ones the same. */
const loadName = (...numbers: readonly number[]) => numbers.map((v) => v.toPrecision(5)).join();
const stressName = (x: Piece) =>
  `${x.kind} ${x.turned} ${x.shared} ${[...x.from].join('+')} ${loadName(x.push, x.cos, x.length, x.pressed * x.mat.width, x.beam?.moment ?? 0, x.beam?.shear ?? 0, ...(x.beam?.spans.flatMap((s) => [s.span, s.bend]) ?? []))}`;

export function tried(
  model: Model,
  site: LoadSite,
  find: Find,
  catalogue: readonly Material[],
  surfaces: readonly Regulated[] = regulated(model, find),
): Trial {
  const all = surfaces.map((r): Roof => ({ r, report: loadsOn(r.surface, site.code, site) }));
  const wallWind = Math.max(
    0,
    ...all.flatMap(({ r, report }) =>
      r.subject === 'wall' ? report.designs.flatMap((d) => (d.kind === 'edge' ? [] : [Math.abs(d.value)])) : [],
    ),
  );
  const roofs = all.filter(
    ({ r, report }) =>
      (r.subject === 'roof' || r.subject === 'canopy') && ['down', 'up'].every((k) => report.designs.some((d) => d.kind === k)),
  );
  const contacts = new Contacts(bodiesOf(model, find));
  const verdicts = new Map<Roof, Verdict>();
  const later = new Set<Roof>();
  const uses = new Map<string, Use>();
  for (const together of structures(roofs, contacts)) {
    verdicts.set(together[0]!, new Structure(together, contacts, model, site, find, catalogue, wallWind).verdict(uses));
    together.slice(1).forEach((x) => later.add(x));
  }
  const under = new Set([...verdicts.values()].flatMap((v) => v.parts.flatMap((p) => (p.kind === 'box' ? [p.id] : []))));
  const loose = model.items.flatMap((i) =>
    i.kind === 'box' && !under.has(i.id) ? pilesOfBox(i, { model, site, find, catalogue }, uses) : [],
  );
  const walls = [...verdicts.values()].some((v) => v.parts.some((p) => p.kind === 'wall' || p.kind === 'stud'));
  return {
    judged: all.map((x) => ({ ...x, v: verdicts.get(x) ?? null, withRoof: later.has(x) || (x.r.subject === 'wall' && walls) })),
    loose,
    use: (id, mat, length, alone) => uses.get(id)?.of(mat, length, alone),
    distinct: (ids) => {
      const seen = new Set<string>();
      return ids.filter((id) => {
        const load = uses.get(id)?.load;
        return load !== undefined && !seen.has(load) && seen.add(load);
      });
    },
  };
}

/** What `site` says of the soil, or null when nobody knows it or no pile holds in it. */
const soilOf = (site: LoadSite): KnownSoil | null => (site.soil && site.soil !== 'bad' ? site.soil : null);
const marginOf = (site: LoadSite) => 1 + (site.margin ?? 0);
const cargoOf = (site: LoadSite) => site.cargo ?? ISO1496.rating.value;

/** Judges piles, and leaves in `uses` what others would bear in their place. */
function judgePiles(piles: readonly PileLoad[], ground: PileSite, catalogue: readonly Material[], uses: Map<string, Use>) {
  const found = checkPile(piles, ground, catalogue);
  for (const p of piles) {
    const head = Math.max(p.m.start.z, p.m.end.z) - p.ground;
    const load = loadName(p.down, p.up, p.weight, p.rests, head, ground.side);
    uses.set(p.m.id, { of: (mat, length) => worstUse(found.other(p, mat, length)), load });
  }
  return found;
}

interface Where {
  readonly model: Model;
  readonly site: LoadSite;
  readonly find: Find;
  readonly catalogue: readonly Material[];
}
/**
 * The piles under the corners of a container, with the roof on it if there is one; `side`: kN on one of
 * them. None until somebody says what is in it: few piles would hold all that a container may weigh.
 */
function pilesOfBox(box: Box, { model, site, find, catalogue }: Where, uses: Map<string, Use>, roof?: OnBox, side = 0): PartVerdict[] {
  const [soil, { cargo }] = [soilOf(site), site];
  const margin = marginOf(site);
  const piles = soil && cargo != null ? cornerPiles(model, find, box, { cargo, margin }, roof) : [];
  if (!soil || !piles.length) return [];
  return judgePiles(piles, { code: site.code, soil, frost: frostAt(site), side, margin }, catalogue, uses).parts;
}

const worstUse = (checks: readonly Check[] | null, alone = false) =>
  checks && worstOf(alone ? checks.filter((c) => c.kind !== 'crushing') : checks);

/** Walls of one material as one line, by the worst of them. */
function alike(parts: readonly PartVerdict[]): PartVerdict[] {
  const by = new Map<string, PartVerdict>();
  for (const p of parts) {
    const old = by.get(p.material);
    by.set(p.material, { ...(old && old.use >= p.use ? old : p), count: (old?.count ?? 0) + 1 });
  }
  return [...by.values()];
}

const pressedBy = ({ id, bearers, spacing }: Regulated, q: number): Pressed => ({ id, bearers, spacing, q });

/** Roofs that share a post, a beam, a wall or a container have to be judged as one. */
function structures(roofs: readonly Roof[], contacts: Contacts): Roof[][] {
  const groups: { roofs: Roof[]; ids: Set<string> }[] = [];
  for (const roof of roofs) {
    const flow = follow(contacts, [pressedBy(roof.r, 1)]);
    const ids = new Set([...flow.sticks.map((s) => s.id), ...flow.ends.map((e) => e.id)]);
    const [first, ...more] = groups.filter((g) => [...ids].some((id) => g.ids.has(id)));
    if (!first) {
      groups.push({ roofs: [roof], ids });
      continue;
    }
    for (const g of [{ roofs: [roof], ids }, ...more]) {
      first.roofs.push(...g.roofs);
      g.ids.forEach((id) => first.ids.add(id));
    }
    for (const g of more) groups.splice(groups.indexOf(g), 1);
  }
  return groups.map((g) => g.roofs);
}

const ORDER: readonly PartKind[] = ['batten', 'rafter', 'beam', 'post', 'stud', 'wall', 'box', 'pile'];

/** What one roof brings under every way it can be loaded, kPa of plan. */
interface Cases extends Brought {
  readonly up: number;
  /** Own weight that is always there, taken low. */
  readonly rests: number;
  /** kN from the side. */
  readonly sideways: number;
}

/** Shorter than this a post is a block, which does not tip over, mm. */
const BLOCK = 300;

/** Roofs on common supports, from the battens to the soil. */
class Structure {
  private readonly margin: number;
  private readonly cases: ReadonlyMap<string, Cases>;
  /** The load pressing, lifting, and only its own weight. */
  private readonly flows: readonly [down: Flow, up: Flow, rests: Flow];
  private readonly sideways: number;
  private readonly sticks: ReadonlyMap<string, Stick>;

  constructor(
    private readonly roofs: readonly Roof[],
    private readonly contacts: Contacts,
    private readonly model: Model,
    private readonly site: LoadSite,
    private readonly find: Find,
    private readonly catalogue: readonly Material[],
    /** Wind on the walls of the building, kPa, safety factors included. */
    private readonly wallWind: number,
  ) {
    this.margin = marginOf(site);
    this.sticks = new Map(sticksOf(model, find).map((s) => [s.m.id, s]));
    this.cases = new Map(roofs.map((x) => [x.r.id, this.casesOf(x)]));
    const grain = site.code === 'eu' ? 30 : 0; // the Eurocode lets the grain past a support help, 6.1.5
    const flow = (of: (c: Cases) => number) =>
      follow(contacts, roofs.map(({ r }) => pressedBy(r, of(this.cases.get(r.id)!))), grain); // prettier-ignore
    this.flows = [flow((c) => c.q), flow((c) => c.up), flow((c) => c.rests)];
    this.sideways = [...this.cases.values()].reduce((s, c) => s + c.sideways, 0);
  }

  private casesOf({ r, report }: Roof): Cases {
    const { margin } = this;
    const load = (kind: Report['loads'][number]['kind']) => Math.abs(report.loads.find((l) => l.kind === kind)?.value ?? 0);
    const [down, up] = (['down', 'up'] as const).map((k) => report.designs.find((d) => d.kind === k)!.value * margin) as [number, number];
    const wind = windFactor(this.site.code) * margin;
    // the windward edge gets more of the wind than an even share
    const windy = 1 + (report.uneven - 1) * Math.min(1, (wind * load('windDown')) / down);
    const service = { dead: load('dead') * margin, snow: Math.max(load('snow'), load('drift')) * margin };
    const slope = r.surface.slope * RAD;
    // what of the wind on the roof is level, and a little for rubbing along it
    const level = (Math.sin(slope) + RUB) / Math.cos(slope);
    return {
      q: down * windy,
      up: up < 0 ? up * report.uneven : up,
      rests: 0.9 * load('dead'),
      service,
      deadShare: Math.min(1, (1.4 * service.dead) / down),
      sideways: wind * Math.max(load('windDown'), load('windUp')) * r.plan * level,
    };
  }

  private force(of: (f: Flow) => number): Force {
    const [down, up] = [of(this.flows[0]) / 1000, of(this.flows[1]) / 1000];
    return { down: Math.max(0, down, up), up: Math.max(0, -down, -up) };
  }
  private ends(on: Flow['ends'][number]['on']): (Force & { id: string; rests: number })[] {
    return this.flows[0].ends.flatMap((e, i) =>
      e.on === on ? [{ id: e.id, ...this.force((f) => f.ends[i]!.force), rests: this.flows[2].ends[i]!.force / 1000 }] : [],
    );
  }
  /** What a load does to a stick, with what that is made of. */
  private piece = (x: Loaded): Piece => ({ ...x, mat: this.sticks.get(x.id)!.mat });
  /** The worst joint of a kind. */
  private joint(kind: 'rafter' | 'beam'): Force | null {
    const all = this.flows[0].meetings.flatMap((j, i) =>
      j.kind === kind && (kind === 'rafter' || j.on === 'post' || j.on === 'pile') ? [this.force((f) => f.meetings[i]!.force)] : [],
    );
    return all.length ? { down: Math.max(...all.map((f) => f.down)), up: Math.max(...all.map((f) => f.up)) } : null;
  }

  /** The least wood a strap has between it and the other one where a beam is on a post, mm. */
  private strapped(): number {
    const wide = this.flows[0].meetings.flatMap((j) => {
      if (j.kind !== 'beam' || j.on !== 'post') return [];
      const [beam, post] = [this.sticks.get(j.upper), this.sticks.get(j.lower)];
      return beam && post ? [Math.min(beam.mat.width, post.mat.width, post.mat.height)] : [];
    });
    return wide.length ? Math.min(...wide) : 100;
  }

  /** Every beam under the rafters stands on posts, whatever those stand on: nothing else keeps them upright. */
  private isOnStilts({ meetings }: Flow): boolean {
    const rafters = new Set(this.roofs.flatMap(({ r }) => r.bearers.map((b) => b.id)));
    const beams = new Set(meetings.flatMap((m) => (rafters.has(m.upper) ? (this.contacts.bar(m.lower) ?? []) : [])));
    const isOnPosts = (b: Bar) =>
      !this.contacts.bed(b) && this.contacts.below(b).every(({ rest }) => rest.on === 'post' && rest.post.length > BLOCK);
    return beams.size > 0 && [...beams].every(isOnPosts);
  }

  /** Leaves in `uses` what every stick and pile would bear if it were another one. */
  verdict(uses: Map<string, Use>): Verdict {
    const { site, model, find, margin, flows, sideways, roofs, catalogue } = this;
    const [pressing, lifting] = flows;
    if (roofs.every(({ r }) => !r.bearers.length))
      return { state: 'unclear', parts: [], doubts: [{ code: 'bearers', ids: [] }], needs: [], asks: [], pileUp: null, wants: [] };
    const doubts = new Map<Doubt, Set<string>>();
    const doubt = (code: Doubt, id = '') => doubts.set(code, (doubts.get(code) ?? new Set()).add(id));
    pressing.unclear.forEach((d) => doubt(d.code, d.id));

    // ---- sticks, and the walls they stand on
    const grade = gradeOf(site.code, site.timber);
    const spacing = roofs[0]!.r.spacing;
    const checks = new StickChecks(site.code, grade, this.cases, catalogue);
    const lines = wallLines(model, find, [pressing.ends, lifting.ends]);
    const wallWind = this.wallWind * margin;
    const [firm, framed] = [lines.filter(isSolid), lines.filter((l) => !isSolid(l))];
    const wall = studs(model, find, framed, wallWind);
    wall.doubts.forEach((d) => doubt(d.code, d.id));
    const sticks: Stressed[] = [...pressing.sticks.map((x, i) => [this.piece(x), this.piece(lifting.sticks[i]!)]), ...wall.sticks];
    const { parts, unknown } = checks.parts(sticks, spacing);
    for (const cases of sticks)
      uses.set(cases[0]!.id, { of: (mat, _, alone) => worstUse(checks.of(cases, mat), alone), load: cases.map(stressName).join(' / ') });
    // thin boards are not in the tables of every code: roofing makers give the spans of theirs
    unknown.filter((x) => x.kind !== 'batten').forEach((x) => doubt('material', x.id));
    const heavy = firm.length ? solids(model, find, firm, { code: site.code, grade, sideways, wallWind, margin }) : null;
    if (heavy) parts.push(...alike(heavy.parts));
    else if (framed.length) {
      const rack = racking(model, find, framed, { code: site.code, sideways, wallWind });
      const { id } = framed[0]!.plates[0]!;
      if (rack) parts.push({ kind: 'wall', material: '', count: 1, id, use: rack.use, checks: [rack], span: 0 });
      else doubt('openSide', id);
    }

    // ---- what it stands on
    const soil = soilOf(site);
    const frost = soil ? frostAt(site) : null;
    const cargo = cargoOf(site);
    const [piles, feet, boxEnds] = [this.piles(), this.ends('ground'), this.ends('box')];
    const boxes = boxEnds.flatMap((e) => {
      const box = model.items.find((i): i is Box => i.kind === 'box' && i.id === e.id)!;
      return containerKind(box) ? [{ ...e, box }] : [];
    });
    parts.push(...boxes.map((b) => containerPart(b, sideways, cargo)));
    const onPosts = !boxEnds.length && !lines.length;
    const posts = piles.length + feet.length;
    const side = onPosts && piles.length ? (sideways / posts) * (posts > 1 ? UNEVEN : 1) : 0;
    const ground: PileSite | null = soil && { code: site.code, soil, frost, side, margin };
    const inSoil = ground && judgePiles(piles, ground, catalogue, uses);
    parts.push(...(inSoil ? inSoil.parts : []));
    const byBox = boxes.map((b) => ({ b, piles: pilesOfBox(b.box, { model, site, find, catalogue }, uses, b, (sideways / 4) * UNEVEN) }));
    parts.push(...byBox.flatMap((x) => x.piles));
    const footed = byBox.flatMap(({ b, piles: own }) => (own.length ? [] : [b]));

    const walls = lines.length
      ? {
          ...this.force((f) => f.ends.reduce((s, e) => s + (e.on === 'wall' ? e.force : 0), 0)),
          run: lines.reduce((s, l) => s + l.run, 0) / 1000,
        }
      : null;
    const stands = piles.length > 0 || feet.length > 0 || boxes.length > 0 || !!walls;
    if (site.soil === 'bad' && stands) doubt('soil');
    if (site.frost == null && stands && neverThaws(site.code, site.place)) doubt('permafrost');
    if (roofs.some((x) => x.report.notes.includes('valley'))) doubt('valley');

    // ---- what the model does not show, and what only others can tell
    const known = parts.some((p) => p.kind === 'batten');
    const { battenStep, thrusts } = pressing;
    const designs = (kind: 'down' | 'up' | 'edge') =>
      roofs.map((x) => (x.report.designs.find((d) => d.kind === kind)?.value ?? 0) * margin);
    const edge = Math.max(0, ...designs('edge').map((v) => -v), ...designs('up').map((v) => -v));
    const strongest = thrusts.map((t, i) => ({ ...t, force: Math.max(Math.abs(t.force), Math.abs(lifting.thrusts[i]!.force)) / 1000 }));
    const needs = needsOf(
      {
        rafter: this.joint('rafter'),
        beam: this.joint('beam'),
        strapped: this.strapped(),
        tie: strongest.length ? most(strongest, (t) => t.force) : null,
        batten: battenStep && spacing && edge ? (edge * battenStep * spacing) / 1e6 : null,
        sheet: { down: Math.max(...designs('down')), up: edge, step: known ? battenStep : null },
        sideways,
        onPosts: (onPosts && pressing.sticks.some((s) => s.kind === 'post')) || this.isOnStilts(pressing),
        boxes,
        footed,
        feet,
        walls,
      },
      model,
      { code: site.code, grade, soil, frost, cargo, margin },
    );
    if (heavy?.dowels) needs.unshift(heavy.dowels);
    const asks: Ask[] = [];
    const ask = (kind: Ask['kind'], list: readonly Force[]) => {
      if (!list.length) return;
      const { down } = most(list, (f) => f.down);
      asks.push({ kind, count: list.length, down, up: Math.max(...list.map((f) => f.up)) });
    };
    ask('pile', piles.filter((p) => !(inSoil && inSoil.checked.has(p.m.id)))); // prettier-ignore
    if (!soil) {
      ask('ground', feet);
      ask('wall', walls ? [walls] : []);
    }
    ask('box', boxEnds.filter((e) => !soil || !boxes.some((b) => b.id === e.id))); // prettier-ignore

    const screwed = piles.some((p) => p.mat.pile?.helix);
    const asksSoil = screwed || feet.length > 0 || !!walls || boxes.length > 0;
    const wants: Verdict['wants'][number][] =
      !asksSoil || site.soil === 'bad' ? [] : !site.soil ? ['soil'] : frost === null ? ['frost'] : [];
    const isOnPiles = ({ box }: { readonly box: Box }) => cornerPiles(model, find, box, { cargo, margin }).length > 0;
    if (site.cargo == null && boxes.some(isOnPiles)) wants.push('cargo');
    parts.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || b.use - a.use);
    const failed = parts.some((p) => p.use > 1) || doubts.has('spread');
    return {
      state: failed ? 'no' : doubts.size ? 'unclear' : 'go',
      parts,
      doubts: [...doubts].map(([c, ids]) => ({ code: c, ids: [...ids].filter(Boolean) })),
      needs,
      asks,
      pileUp: piles.length ? Math.max(...piles.map((p) => p.up)) : null,
      wants,
    };
  }

  private piles(): PileLoad[] {
    const ground = firmGroundOf(this.model);
    return this.ends('pile').flatMap((e): PileLoad[] => {
      const own = this.sticks.get(e.id);
      const weight = ((this.flows[0].standing.get(e.id) ?? 0) * G) / 1000;
      return own ? [{ ...own, down: e.down, up: e.up, rests: e.rests, weight, ground: ground(own.m.start.x, own.m.start.y) }] : [];
    });
  }
}

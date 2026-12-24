import { airWants, hoodsApart, usualInside, type AirWant, type CodeId, type Ref, type Weather } from '@buildkit/norms';
import { dist, vec } from '@buildkit/geometry/vec3';
import { FANS } from '@buildkit/physics';
import { roofBases, type Base } from '../generate/bases';
import { spaceOf, type Space } from '../generate/space';
import { envelopeOf, housesOf, type HouseGroup } from '../heat/envelope';
import { codeOf, heatPlanOf, weatherOf } from '../heat/report';
import type { Material } from '../materials/materials';
import type { AirWay, FramingModel, HeatPlan, Item } from '../model/model';
import { panelFrame } from '../model/geometry';
import { posed } from '../model/pose';
import { atticOf, crawlOf, gapsOf, type ClosedSpace } from './closed';
import { flowsOn, openingsOf, situationsOf, type Flows, type Openings, type Situation } from './flows';
import { holesOf, type HoleNeeded } from './holes';
import { ductsOf, type Ducts } from './system';

/** Whether there is enough fresh air in a house or a container, where it goes, and what is wrong with that. */
export interface AirReport {
  /** Id of the house or the container. */
  readonly key: string;
  readonly name: string;
  readonly isBox: boolean;
  readonly code: CodeId;
  readonly weather: Weather | null;
  readonly plan: HeatPlan;
  /** m² and m³ of the rooms. */
  readonly area: number;
  readonly volume: number;
  /** What the code asks for; nothing of a container. */
  readonly want: AirWant | null;
  /** m³/h with the kitchen and the baths in use. */
  readonly boost: number;
  /** What is drawn. */
  readonly drawn: AirWay | 'none';
  /** m³/h there is and there has to be, on the day that counts: calm and mild for what airs by itself. */
  readonly has: number;
  readonly need: number;
  readonly ok: boolean;
  readonly days: readonly Flows[];
  readonly ducts: Ducts | null;
  readonly holes: readonly HoleNeeded[];
  /** mm under the lowest duct in the rooms. */
  readonly headroom: number | null;
  readonly closed: readonly ClosedSpace[];
  readonly faults: readonly AirFault[];
  /** The group of its ducts and vents. */
  readonly group: string | null;
}
export type FaultCode =
  | 'weak' // fans move `is` m³/h, the kitchen and the baths want `least`
  | 'loose' // ducts or valves that lead nowhere, `is` of them
  | 'uneven' // the fan brings `is` m³/h and takes `least`
  | 'sucks' // `is` Pa less in the rooms than outside: inlets are missing
  | 'fast' // air is heard: `is` m/s, `least` is the limit
  | 'heavy' // the fan has to make `is` Pa, more than small ones do
  | 'hoods' // intake and exhaust `is` mm apart, `least` asked
  | 'holes' // `is` sticks would be cut that may not be
  | 'low'; // `is` mm under a duct
export interface AirFault {
  readonly code: FaultCode;
  readonly is: number;
  readonly least?: number;
  readonly ref?: Ref;
  readonly ids?: readonly string[];
}

type Find = (id: string) => Material | undefined;
type World = Pick<FramingModel, 'items' | 'groups' | 'preset' | 'site' | 'heat' | 'land'>;

/** Houses and containers that can be aired, houses first. */
export const airedBases = (model: Pick<FramingModel, 'items' | 'groups'>): readonly Base[] => {
  const houses = new Set(housesOf(model).map((h) => h.id));
  const all = roofBases(model);
  return [...all.filter((b) => houses.has(b.key)), ...all.filter((b) => b.clampable)];
};
/** Ducts and vents made on it. */
export const ductGroupOf = (model: Pick<FramingModel, 'groups'>, key: string) =>
  model.groups.find((g) => g.made?.by === 'ducts' && g.made.with.on === key);

/** m² and m³ of its rooms, and the pitch of the roof over it. */
export function roomsOf(model: World, space: Space, find: Find) {
  const house = housesOf(model).find((h): h is HouseGroup => h.id === space.key);
  const envelope = house ? envelopeOf(model, house, find) : null;
  const area = envelope?.floor ?? ((space.length - 2 * space.wall) * (space.width - 2 * space.wall)) / 1e6;
  const volume = envelope?.volume ?? (area * (space.lid - space.floor)) / 1000;
  const slopes = space.items.flatMap((i) => (i.kind === 'panel' && i.role === 'covering' ? [Math.abs(panelFrame(i).side.z)] : []));
  const pitch = slopes.length ? (Math.acos(Math.min(1, ...slopes)) * 180) / Math.PI : 0;
  return { envelope, area, volume, pitch };
}
export const wantOf = (model: World, rooms: { readonly area: number; readonly volume: number }, air: AirWay) => {
  const plan = heatPlanOf(model);
  const { people, bedrooms, baths, toilets } = plan;
  const want = airWants(codeOf(model), weatherOf(model), { ...rooms, people, bedrooms, baths, toilets, balanced: air === 'recuperator' });
  return { want, boost: Math.max(want.always, want.kitchen + baths * want.bath + toilets * want.toilet) };
};

const HEARD = { main: 3.5, branch: 2.5 }; // m/s, the upper ends of what SP 60 has in table Л.1
const MOST = 150; // Pa: what small duct fans and house units make at the flow they are rated for
const LOW = 2000; // mm of headroom, own estimate
const CLOSE = 0.98;

/** Everything of a base that flows are worked out from, for other days and winds. */
export function openingsAt(model: World, base: Base, find: Find) {
  const space = spaceOf(model, base, find);
  const rooms = roomsOf(model, space, find);
  const plan = heatPlanOf(model);
  const own = model.items.filter((i) => isIn(space, i, model));
  const ducts = ductsOf(own, find);
  // nobody has measured how tight a closed container is: it is taken for tight
  const leak = base.isBox ? 0 : plan.leak * rooms.volume;
  return { space, rooms, own, openings: openingsOf({ items: own }, space, ducts, { volume: rooms.volume, leak, pitch: rooms.pitch }) };
}
/** Hardware and ducts that are at this base: made on it, or drawn by hand where no other's are. */
function isIn(space: Space, i: Item, model: World): boolean {
  const isAir = (i.kind === 'member' && i.role === 'duct') || (i.kind === 'part' && !['corner-clamp', 'rail-bracket', 'bolt-m12'].includes(i.part)); // prettier-ignore
  if (!isAir) return false;
  const made = model.groups.find((g) => g.id === i.group)?.made;
  if (made?.by === 'ducts') return made.with.on === space.key;
  const p = i.kind === 'member' ? i.start : i.at;
  const [x, y] = [p.x - space.pose.by.x, p.y - space.pose.by.y];
  const far = Math.max(space.length, space.width) + 1500;
  return Math.abs(x) < far && Math.abs(y) < far;
}
export const insideOf = (model: World): number => heatPlanOf(model).inside ?? usualInside(codeOf(model), weatherOf(model));

/** What moves the air, by what is drawn. */
function drawnOf({ ducts, vents }: Openings) {
  const drives = ducts?.drives ?? [];
  const flowOf = (way: 'in' | 'out') => drives.filter((d) => d.way === way).reduce((s, d) => s + d.flow, 0);
  const [brings, takes] = [flowOf('in'), flowOf('out')];
  const isNatural = vents.length > 0 || !!ducts?.risers.length;
  const drawn: AirReport['drawn'] = brings && takes ? 'recuperator' : brings || takes ? 'fans' : isNatural ? 'natural' : 'none';
  return { drives, brings, takes, drawn, moved: drawn === 'recuperator' ? Math.min(brings, takes) : brings + takes };
}
function closedOf(model: World, space: Space, { envelope, pitch }: ReturnType<typeof roomsOf>, find: Find): readonly ClosedSpace[] {
  if (!envelope) return [];
  const [code, weather] = [codeOf(model), weatherOf(model)];
  const hasJoists = !!envelope.spec.joist && !envelope.spec.base;
  const spaces = [crawlOf(model, space, hasJoists, code, find), atticOf(space, code, weather, pitch)];
  return [...spaces.flatMap((c): readonly ClosedSpace[] => (c ? [c] : [])), ...gapsOf(envelope, code, weather, find)];
}

export function airReportOf(model: World, find: Find, key?: string): AirReport | null {
  const bases = airedBases(model);
  const base = key === undefined ? bases[0] : bases.find((b) => b.key === key);
  if (!base) return null;
  const [code, weather, plan] = [codeOf(model), weatherOf(model), heatPlanOf(model)];
  const { space, rooms, own, openings } = openingsAt(model, base, find);
  const { ducts } = openings;
  const { drives, moved, drawn } = drawnOf(openings);
  const asked = wantOf(model, rooms, drawn === 'none' ? plan.air : drawn);
  const want = base.isBox ? null : asked.want;
  const need = want?.always ?? 0;
  const site = { code, ...(model.site && { terrain: model.site.terrain }) };
  const inside = insideOf(model);
  // along a closed container wind draws hardly any air through: it is shown from a corner
  const from = base.isBox ? cornerOf(space) : undefined;
  const days = daysOf(weather, inside, !!base.isBox).map((s) => flowsOn(openings, s, site, need, from));
  const calm = days[0]!;
  // fans run as hard as it takes, and harder when somebody cooks or washes
  const has = drives.length ? Math.min(moved, Math.max(need, 0) || moved) : calm.fresh;
  const isWeak = !!want && drives.length > 0 && moved < asked.boost * CLOSE;
  const holes = holesOf(model, own, find);
  const headroom = headroomOf(own, space, find);
  return {
    key: base.key,
    name: base.name,
    isBox: !!base.isBox,
    code,
    weather,
    plan,
    area: rooms.area,
    volume: rooms.volume,
    want,
    boost: base.isBox ? 0 : asked.boost,
    drawn,
    has,
    need,
    ok: base.isBox ? drawn !== 'none' : has >= need * CLOSE && !isWeak,
    days,
    ducts,
    holes,
    headroom,
    closed: closedOf(model, space, rooms, find),
    faults: faultsOf({ ...drawnOf(openings), weak: isWeak ? { is: moved, least: asked.boost } : null, ducts, calm, holes, headroom, code }),
    group: ductGroupOf(model, base.key)?.id ?? null,
  };
}

/** Where wind comes from that blows at the front right corner of a thing, ° clockwise from the far side of the drawing. */
function cornerOf({ pose }: Space): number {
  const p = posed(pose, vec(1, -1, 0));
  return ((Math.atan2(p.x - pose.by.x, p.y - pose.by.y) * 180) / Math.PI + 360) % 360;
}
/** A container is aired for what is in it: as cold as the street, by the usual wind. */
function daysOf(w: Weather | null, inside: number, isBox: boolean): readonly Situation[] {
  const all = situationsOf(w, inside);
  if (!isBox) return all;
  const mean = w ? w.wind.reduce((a, b) => a + b, 0) / w.wind.length : 0;
  const store = w ? [{ day: 'wind', outside: 5, inside: 5, wind: mean, windows: 'closed' } as const] : [];
  return [...all.filter((s) => s.day === 'calm' || s.day === 'winter'), ...store];
}

function headroomOf(own: readonly Item[], space: Space, find: Find): number | null {
  const [floor, lid] = [space.floor, space.lid].map((z) => z + space.pose.by.z) as [number, number];
  const lows = own.flatMap((i) => {
    if (i.kind !== 'member' || Math.abs(i.end.z - i.start.z) > 1 || i.start.z > lid || i.start.z < floor) return [];
    const m = find(i.material);
    return m?.kind === 'stick' ? [i.start.z - m.width / 2 - floor] : [];
  });
  return lows.length ? Math.min(...lows) : null;
}

interface Seen {
  readonly weak: { readonly is: number; readonly least: number } | null;
  readonly ducts: Ducts | null;
  readonly drives: Ducts['drives'];
  readonly brings: number;
  readonly takes: number;
  readonly calm: Flows;
  readonly holes: readonly HoleNeeded[];
  readonly headroom: number | null;
  readonly code: CodeId;
  readonly drawn: AirReport['drawn'];
}
function faultsOf({ weak, ducts, drives, brings, takes, calm, holes, headroom, code, drawn }: Seen): readonly AirFault[] {
  const faults: AirFault[] = [];
  if (weak) faults.push({ code: 'weak', ...weak });
  if (ducts?.loose.length) faults.push({ code: 'loose', is: ducts.loose.length, ids: ducts.loose });
  if (drawn === 'recuperator' && Math.abs(brings - takes) > 0.1 * Math.max(brings, takes))
    faults.push({ code: 'uneven', is: brings, least: takes });
  const most = FANS.inlet.value.at;
  if (drawn === 'fans' && calm.pressure < -most) faults.push({ code: 'sucks', is: -calm.pressure, least: most });
  for (const kind of ['main', 'branch'] as const) {
    const speed = ducts?.fastest[kind] ?? 0;
    if (speed > HEARD[kind] * 1.02) faults.push({ code: 'fast', is: speed, least: HEARD[kind], ref: { doc: 'sp60', clause: 'T Л.1' } });
  }
  const hardest = Math.max(0, ...drives.map((d) => d.pressure));
  if (hardest > MOST) faults.push({ code: 'heavy', is: hardest, least: MOST });
  if (ducts?.intake && ducts.exhaust) {
    const { least, ref } = hoodsApart(code);
    const is = dist(ducts.intake, ducts.exhaust);
    if (is < least) faults.push({ code: 'hoods', is, least, ref });
  }
  const bad = holes.filter((h) => h.state !== 'ok');
  if (bad.length) faults.push({ code: 'holes', is: bad.length, ids: bad.flatMap((h) => (h.stick ? [h.stick] : [])), ref: { doc: 'ircVents', clause: 'R502.8.1, R602.6' } }); // prettier-ignore
  if (headroom !== null && headroom < LOW) faults.push({ code: 'low', is: headroom, least: LOW });
  return faults;
}
export type { Openings };

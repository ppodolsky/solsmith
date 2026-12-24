import { add, dot, scale, sub, vec, ZERO, type Vec3 } from '@buildkit/geometry/vec3';
import type { AirWant, CodeId, Weather } from '@buildkit/norms';
import { landOf } from '@buildkit/norms';
import {
  airedOneSide,
  airflows,
  FANS,
  FLOW,
  GRILLE,
  m3h,
  roofPressure,
  tiltShare,
  wallPressure,
  windAt,
  windPush,
  type AirLink,
  type AirPlace,
} from '@buildkit/physics';
import type { Space } from '../generate/space';
import type { WallSide } from '../generate/walls';
import type { Material } from '../materials/materials';
import type { FramingModel, Item, Part } from '../model/model';
import { boundsOf } from '../model/geometry';
import { posed, undone } from '../model/pose';
import type { Ducts } from './system';

/**
 * Where air goes in a house or a container: its rooms are one space, as nothing in the drawing parts
 * them; around it is the wind. Everything that lets air through is a link between them.
 */
export const AIR_DAYS = ['calm', 'winter', 'wind', 'summer'] as const;
export type AirDay = (typeof AIR_DAYS)[number];
export const WINDOWS = ['closed', 'tilted', 'open'] as const;
export type WindowState = (typeof WINDOWS)[number];

interface Site {
  readonly code: CodeId;
  readonly terrain?: string;
}
/** What it is like outside and inside: °C, m/s 10 m over a field. */
export interface Situation {
  readonly day: AirDay;
  readonly outside: number;
  readonly inside: number;
  readonly wind: number;
  readonly windows: WindowState;
}
export interface Passage {
  /** Of the thing it goes through; of leaks, the side they are on. */
  readonly id: string;
  readonly by: 'window' | 'vent' | 'riser' | 'fan' | 'leak';
  /** In the drawing: where, and which way is out. */
  readonly at: Vec3;
  readonly way: Vec3;
  /** m³/h into the rooms and out of them. */
  readonly in: number;
  readonly out: number;
}
export interface Flows extends Situation {
  /** Where the wind comes from, ° clockwise from the far side of the drawing; the one that airs least. Null when it is calm. */
  readonly from: number | null;
  readonly converged: boolean;
  /** m³/h of air from outside, and times an hour that it changes all of it. */
  readonly fresh: number;
  readonly changes: number;
  /** Pa in the rooms over the street, at the floor. */
  readonly pressure: number;
  readonly passages: readonly Passage[];
}

type Find = (id: string) => Material | undefined;
/** Everything air can go through, once for all days. */
export interface Openings {
  readonly space: Space;
  readonly volume: number;
  /** m³/h at 50 Pa. */
  readonly leak: number;
  readonly pitch: number;
  readonly ducts: Ducts | null;
  readonly vents: readonly { readonly part: Part; readonly side: WallSide; readonly own: Vec3 }[];
  readonly windows: readonly {
    readonly id: string;
    readonly side: WallSide;
    readonly own: Vec3;
    readonly width: number;
    readonly height: number;
  }[];
}

const SIDES: Readonly<Record<WallSide, Vec3>> = { front: vec(0, -1, 0), right: vec(1, 0, 0), back: vec(0, 1, 0), left: vec(-1, 0, 0) };
export const WALL_SIDES = Object.keys(SIDES) as WallSide[];
const REACH = 500; // mm from the face of a wall to what is taken to be in it

/** Which wall something is on, seen from the middle of the house. */
export function sideAt(space: Pick<Space, 'length' | 'width'>, p: Vec3): WallSide {
  const { length: L, width: W } = space;
  const away: Readonly<Record<WallSide, number>> = { front: p.y, right: L - p.x, back: W - p.y, left: p.x };
  return WALL_SIDES.reduce((a, b) => (Math.abs(away[b]) < Math.abs(away[a]) ? b : a));
}

export function openingsOf(
  model: Pick<FramingModel, 'items'>,
  space: Space,
  ducts: Ducts | null,
  house: { readonly volume: number; readonly leak: number; readonly pitch: number },
): Openings {
  const back = undone(space.pose);
  const isOn = (p: Vec3) => {
    const isBy = p.x > -REACH && p.x < space.length + REACH && p.y > -REACH && p.y < space.width + REACH;
    return isBy && p.z > space.floor && p.z < space.lid;
  };
  const vents = model.items.flatMap((i) => {
    if (i.kind !== 'part' || (i.part !== 'wall-vent' && i.part !== 'grille')) return [];
    const own = posed(back, i.at);
    return isOn(own) ? [{ part: i, side: sideAt(space, own), own }] : [];
  });
  const windows = space.items.flatMap((i: Item) => {
    if (i.kind !== 'panel' || i.role !== 'window') return [];
    const { min, max } = boundsOf(i.points)!;
    const own = scale(add(min, max), 0.5);
    return [{ id: i.id, side: sideAt(space, own), own, width: Math.max(max.x - min.x, max.y - min.y), height: max.z - min.z }];
  });
  return { ...house, space, ducts, vents, windows };
}

const M = 1000;
/** m² that lets as much through as a grille or a wall inlet does. */
export function openArea({ part, d = 125, d2 = 0 }: Pick<Part, 'part' | 'd' | 'd2'>): number {
  if (part === 'grille') return ((d * d2) / M ** 2) * GRILLE.free.value;
  const { flow, at } = FANS.inlet.value;
  const known = flow / 3600 / (FLOW.door.value * Math.sqrt((2 * at) / 1.2));
  return known * (d / 125) ** 2;
}

/** A link between the rooms and the street, and where it is: in the axes of the house. */
interface Drawn {
  readonly link: AirLink;
  readonly by: Passage['by'];
  readonly own: Vec3;
  readonly way: Vec3;
}
/** Leaks over the walls by their area, a quarter and three quarters up, and the rest of them at the ceiling. */
function leaksOf(o: Openings): readonly Drawn[] {
  if (o.leak <= 0) return [];
  const { length: L, width: W, floor, lid } = o.space;
  const [low, high] = [floor / M, lid / M];
  const long: Readonly<Record<WallSide, number>> = { front: L, right: W, back: L, left: W };
  const walls = ((2 * (L + W)) / M) * (high - low);
  const all = walls + (L * W) / M ** 2;
  const leak = o.leak / 3600 / 50 ** FLOW.crack.value;
  const inWalls = WALL_SIDES.flatMap((side) =>
    [0.25, 0.75].map((up) => {
      const at = low + up * (high - low);
      const flow = (leak * (long[side] / M) * (high - low)) / all / 2;
      const own = vec(L / 2 + (SIDES[side].x * L) / 2, W / 2 + (SIDES[side].y * W) / 2, at * M);
      const link: AirLink = { id: `leak-${side}-${up}`, from: side, to: 'rooms', at, by: { kind: 'crack', flow } };
      return { link, by: 'leak' as const, own, way: SIDES[side] };
    }),
  );
  const top: AirLink = { id: 'leak-top', from: 'roof', to: 'rooms', at: high, by: { kind: 'crack', flow: leak * (1 - walls / all) } };
  return [...inWalls, { link: top, by: 'leak', own: vec(L / 2, W / 2, lid), way: vec(0, 0, 1) }];
}

/** Vents, and windows on a day when they are not closed. */
function holesOf({ vents, windows }: Openings, s: Situation): readonly Drawn[] {
  const inWalls = vents.map(({ part, side, own }): Drawn => {
    const link: AirLink = { id: part.id, from: side, to: 'rooms', at: own.z / M, by: { kind: 'hole', area: openArea(part) } };
    return { link, by: 'vent', own, way: SIDES[side] };
  });
  if (s.windows === 'closed') return inWalls;
  const share = s.windows === 'open' ? 1 : tiltShare(TILT);
  const open = windows.map(({ id, side, own, width, height }): Drawn => {
    const by = { kind: 'opening', width: (width / M) * share, height: height / M, share: FLOW.opening.value } as const;
    return { link: { id, from: side, to: 'rooms', at: (own.z - height / 2) / M, by }, by: 'window', own, way: SIDES[side] };
  });
  return [...inWalls, ...open];
}
/** Ducts that air rises in, and fans that move as much whatever the wind. */
function ductsIn({ ducts, space }: Openings, s: Situation, run: number): readonly Drawn[] {
  if (!ducts) return [];
  const back = undone(space.pose);
  const UP = vec(0, 0, 1);
  const risers = ducts.risers.map((r): Drawn => {
    const [a, b] = [posed(back, r.low), posed(back, r.high)];
    const by = { kind: 'duct', d: r.d / M, length: r.length, local: r.local } as const;
    return { link: { id: r.id, from: 'rooms', to: 'roof', at: a.z / M, end: b.z / M, by }, by: 'riser', own: b, way: UP };
  });
  const fans = ducts.drives.map((d): Drawn => {
    const mouth = d.way === 'in' ? ducts.intake : ducts.exhaust;
    const own = mouth ? posed(back, mouth) : ZERO;
    const ends = d.way === 'in' ? { from: 'still', to: 'rooms' } : { from: 'rooms', to: 'still' };
    // valves are set by the air of the rooms: cold air is less before it is warmed
    const cold = d.way === 'in' ? (273.15 + s.outside) / (273.15 + s.inside) : 1;
    const by = { kind: 'steady', flow: (Math.min(d.flow, run || d.flow) / 3600) * cold } as const;
    const isInRoof = own.x > 0 && own.x < space.length && own.y > 0 && own.y < space.width;
    return { link: { id: `fan-${d.way}`, ...ends, at: own.z / M, by }, by: 'fan', own, way: isInRoof ? UP : SIDES[sideAt(space, own)] }; // prettier-ignore
  });
  return [...risers, ...fans];
}

/** The rooms, and the street at each wall and over the roof with what the wind presses there. */
function placesOf(o: Openings, s: Situation, from: number, site: Site): readonly AirPlace[] {
  const { space, pitch } = o;
  const land = landOf(site.code, site.terrain);
  const speed = windAt(s.wind, space.ridge / M, land);
  const push = windPush(speed, s.outside);
  const turned = (v: Vec3) => sub(posed(space.pose, v), space.pose.by);
  const comes = vec(Math.sin((from * Math.PI) / 180), Math.cos((from * Math.PI) / 180), 0);
  const [L, W] = [space.length, space.width];
  const pressureOn = (side: WallSide) => {
    const angle = (Math.acos(Math.max(-1, Math.min(1, dot(turned(SIDES[side]), comes)))) * 180) / Math.PI;
    return wallPressure(angle, side === 'front' || side === 'back' ? L / W : W / L) * push;
  };
  return [
    { id: 'rooms', t: s.inside },
    ...WALL_SIDES.map((id) => ({ id, t: s.outside, pressure: pressureOn(id) })),
    { id: 'roof', t: s.outside, pressure: roofPressure(pitch, land) * push },
    { id: 'still', t: s.outside, pressure: 0 },
  ];
}

/** What goes through everything on such a day with the wind from one side; `run` m³/h: how hard fans work all day. */
function flowsFrom(o: Openings, s: Situation, from: number, site: Site, run: number): Flows {
  const { space } = o;
  const turned = (v: Vec3) => sub(posed(space.pose, v), space.pose.by);
  const places = placesOf(o, s, from, site);
  const drawn = [...leaksOf(o), ...holesOf(o, s), ...ductsIn(o, s, run)];
  const links = drawn.map((d) => d.link);
  const solved = airflows(places, links);
  const passages = solved.links.map((f, i): Passage => {
    const isIn = links[i]!.to === 'rooms';
    const [a, b] = [f.there, f.back].map((kg) => m3h(kg, s.inside)) as [number, number];
    const { by, own, way } = drawn[i]!;
    return { id: f.id, by, at: posed(space.pose, own), way: turned(way), in: isIn ? a : b, out: isIn ? b : a };
  });
  const swirl = s.windows === 'closed' ? 0 : swirlOf(o, s);
  const fresh = Math.max(
    passages.reduce((sum, p) => sum + p.in, 0),
    swirl,
  );
  return {
    ...s,
    from: s.wind > 0 ? from : null,
    converged: solved.converged,
    fresh,
    changes: o.volume ? fresh / o.volume : 0,
    pressure: solved.pressures.rooms! + (353 / (273.15 + s.outside) - 353 / (273.15 + s.inside)) * 9.81 * (space.floor / M),
    passages,
  };
}
export const TILT = 10; // ° a window is tilted, as usual

/** What open windows bring by themselves, wall by wall, where no wind goes through the house: EN 15242. */
function swirlOf(o: Openings, s: Situation): number {
  const share = s.windows === 'open' ? 1 : tiltShare(TILT);
  return o.windows.reduce(
    (sum, w) => sum + airedOneSide((w.width * w.height * share) / M ** 2, w.height / M, s.wind, s.inside - s.outside),
    0,
  );
}

const WINDS = [0, 45, 90, 135, 180, 225, 270, 315];
/** On such a day, with the wind from where it airs least, or from where it is said to come. */
export function flowsOn(o: Openings, s: Situation, site: Site, run: number, from?: number): Flows {
  const all = (s.wind <= 0 ? [0] : from === undefined ? WINDS : [from]).map((w) => flowsFrom(o, s, w, site, run));
  return all.reduce((a, b) => (b.fresh < a.fresh ? b : a));
}

const COOL = 5; // °C: codes size what airs by itself for this, without wind
/** Wind that is not reached nine hours in ten: Rayleigh's spread of speeds, √(4 ln 10 / π). */
const WINDY = Math.sqrt((4 * Math.LN10) / Math.PI);
const WARMER = 2; // K by which rooms with open windows are warmer than the street, own estimate
export function situationsOf(w: Weather | null, inside: number): readonly Situation[] {
  const calm: Situation = { day: 'calm', outside: COOL, inside, wind: 0, windows: 'closed' };
  if (!w) return [calm];
  const [cold, hot] = [Math.min(...w.monthly), Math.max(...w.monthly)].map((t) => w.monthly.indexOf(t)) as [number, number];
  const mean = w.wind.reduce((a, b) => a + b, 0) / w.wind.length;
  return [
    calm,
    { day: 'winter', outside: w.monthly[cold]!, inside, wind: w.wind[cold]!, windows: 'closed' },
    { day: 'wind', outside: COOL, inside, wind: mean * WINDY, windows: 'closed' },
    { day: 'summer', outside: w.monthly[hot]!, inside: w.monthly[hot]! + WARMER, wind: w.wind[hot]!, windows: 'open' },
  ];
}
export type { AirWant, Find };

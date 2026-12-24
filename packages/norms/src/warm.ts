import { U_US } from '@buildkit/geometry/units';
import { saturation } from '@buildkit/physics';
import {
  BFS,
  DIN1946,
  EN16798,
  EN17037,
  FI1009,
  FI1010,
  GEG,
  GOST30494,
  IECC,
  IRC_AIR,
  ISO13788,
  ISO6946,
  LBN002,
  NBC936,
  RECUPERATOR,
  SANPIN,
  SP50,
  SP55,
  SP60,
  STO012,
  PRACTICE,
  WT,
  type DocId,
  type Entry,
  type MostHeat,
} from './library';
import type { Weather } from './climate';
import type { CodeId, Ref } from './types';

/** What codes want of a warm house: how well each surface holds heat, how much air there is, how long the sun shines in. */
export const WARM_PARTS = ['wall', 'roof', 'ceiling', 'floor', 'slab', 'window', 'door'] as const;
export type WarmPart = (typeof WARM_PARTS)[number];

export interface WarmHouse {
  /** A wall of solid timber or masonry has its own numbers in some codes. */
  readonly wall: 'frame' | 'timber' | 'masonry';
  /** °C of the rooms. */
  readonly inside: number;
  readonly hasRecovery: boolean;
  readonly heatsFloor: boolean;
}
export interface HeatWant {
  /** Least resistance, m²·K/W. */
  readonly r: number;
  /** Of what lies on the ground: with the ground under it, or by itself. */
  readonly ground: boolean;
  readonly ref: Ref;
  /** The country has no numbers here, and Germany's are taken. */
  readonly borrowed?: true;
}
export type HeatWants = Readonly<Record<WarmPart, HeatWant | null>>;

const at = (doc: DocId, e: Entry<unknown>): Ref => ({ doc, clause: e.clause });
const M3H = 3.6; // m³/h in l/s

/** Degree-days of the season at a temperature inside, °C·day. */
export function degreeDays(w: Weather, inside: number): number {
  if (w.season) return (inside - w.season.mean) * w.season.days;
  return w.monthly.reduce((s, t) => s + (t < SP50.cold.value ? (inside - t) * (365.25 / 12) : 0), 0);
}

const line = (rows: readonly (readonly number[])[], x: number): number => {
  const i = rows.findIndex((r) => r[0]! >= x);
  if (i === 0) return rows[0]![1]!;
  if (i === -1) return rows.at(-1)![1]!;
  const [a, b] = [rows[i - 1]!, rows[i]!];
  return a[1]! + ((b[1]! - a[1]!) * (x - a[0]!)) / (b[0]! - a[0]!);
};

function ruWants(w: Weather, h: WarmHouse): HeatWants {
  const days = degreeDays(w, h.inside);
  const by = ([a, b]: readonly [number, number] | readonly number[]): number => a * days + b;
  const { wall, roof, level } = SP50.wants.value;
  const surface = (r: number): HeatWant => ({ r, ground: true, ref: at('sp50', SP50.wants) });
  const sweats = (h.inside - w.design) / (SP50.drop.value.wall * SP50.inside.value);
  return {
    wall: surface(by(wall)),
    roof: surface(by(roof)),
    ceiling: surface(by(level)),
    floor: surface(by(level)),
    slab: surface(by(level)),
    window: { r: line(SP50.window.value, days), ground: true, ref: at('sp50', SP50.window) },
    door: { r: SP50.door.value * sweats, ground: true, ref: at('sp50', SP50.door) },
  };
}

const COUNTRIES: Readonly<Record<string, readonly [DocId, Entry<MostHeat>]>> = {
  Germany: ['geg', GEG.most],
  Finland: ['fi1010', FI1010.most],
  Sweden: ['bfs', BFS.most],
  Poland: ['wt', WT.most],
  Latvia: ['lbn002', LBN002.most],
};
const countryOf = (w: Weather): string => w.place.slice(w.place.lastIndexOf(', ') + 2);

function euWants(w: Weather, h: WarmHouse): HeatWants {
  const own = COUNTRIES[countryOf(w)];
  const [doc, e] = own ?? COUNTRIES.Germany!;
  const u = e.value;
  const want = (most: number): HeatWant => ({ r: 1 / most, ground: true, ref: at(doc, e), ...(!own && { borrowed: true }) });
  return {
    wall: want(h.wall === 'timber' ? (u.timber ?? u.wall) : u.wall),
    roof: want(u.roof),
    ceiling: want(u.roof),
    floor: want(u.floor),
    slab: want(u.slab),
    window: want(u.window),
    door: want(u.door),
  };
}

/** Column of the American tables: marine zone 4 goes with 5, and 8 with 7. */
function usColumn(w: Weather): number {
  const zone = w.zone ?? '5A';
  const n = zone === '4C' ? '5' : zone.startsWith('8') ? '7' : zone[0]!;
  return Math.max(0, IECC.zones.value.indexOf(n as '5'));
}
function usWants(w: Weather, h: WarmHouse): HeatWants {
  const i = usColumn(w);
  const most = IECC.most.value;
  const want = (u: readonly number[]): HeatWant => ({ r: 1 / (u[i]! * U_US), ground: true, ref: at('iecc', IECC.most) });
  const slab = IECC.slab.value.r[i]! / U_US;
  return {
    wall: want(h.wall === 'frame' ? most.frame : most.mass),
    roof: want(most.roof),
    ceiling: want(most.level),
    floor: want(most.floor),
    slab: slab ? { r: slab, ground: false, ref: at('iecc', IECC.slab) } : null,
    window: want(most.window),
    door: want(most.window),
  };
}
const caColumn = (w: Weather): number => Math.max(0, NBC936.zones.value.indexOf((w.zone ?? '6') as '6'));
function caWants(w: Weather, h: WarmHouse): HeatWants {
  const i = caColumn(w);
  const e = h.hasRecovery ? NBC936.recovered : NBC936.plain;
  const want = (r: readonly number[], from: Entry<unknown> = e, ground = true): HeatWant => ({ r: r[i]!, ground, ref: at('nbc936', from) });
  const opening: HeatWant = { r: 1 / NBC936.window.value[i]!, ground: true, ref: at('nbc936', NBC936.window) };
  return {
    wall: want(e.value.wall),
    roof: want(e.value.roof),
    ceiling: want(e.value.level),
    floor: want(e.value.floor),
    slab: h.heatsFloor ? want(NBC936.heated.value, NBC936.heated, false) : want(e.value.slab, e, false),
    window: opening,
    door: opening,
  };
}

const WANTS: Readonly<Record<CodeId, (w: Weather, h: WarmHouse) => HeatWants>> = { ru: ruWants, eu: euWants, us: usWants, ca: caWants };
/** The least resistance of every part of a house at a place; null for what the code leaves alone there. */
export const heatWants = (code: CodeId, w: Weather, h: WarmHouse): HeatWants => WANTS[code](w, h);

/** °C a code counts on in the rooms. */
export function usualInside(code: CodeId, w: Weather | null): number {
  if (code === 'ca') return NBC936.warm.value;
  if (code !== 'ru') return EN16798.warm.value;
  const { usual, cold, from } = GOST30494.warm.value;
  return w && w.design <= from ? cold : usual;
}

// ---- layers

/** Resistance of the air at both faces; `vented`: behind a gap that air blows through, or under an attic. */
export function skinsOf(code: CodeId, part: WarmPart, vented: boolean): { readonly inside: number; readonly outside: number } {
  if (code === 'ru')
    return { inside: 1 / SP50.inside.value, outside: 1 / (vented ? SP50.outside.value.sheltered : SP50.outside.value.open) };
  const skin = ISO6946.skin.value;
  const inside = part === 'roof' || part === 'ceiling' ? skin.up : part === 'floor' || part === 'slab' ? skin.down : skin.side;
  return { inside, outside: vented ? inside : skin.outside };
}

/** Pressure of vapour in the rooms, Pa; `humidity`: when it is known, a share. */
export function insidePressure(code: CodeId, inside: number, outside: { t: number; pressure: number }, humidity: number | null): number {
  const full = saturation(inside);
  if (humidity !== null) return humidity * full;
  if (code === 'ru') return SP50.damp.value * full;
  const { at: most, none } = ISO13788.excess.value;
  const more = most * Math.min(1, Math.max(0, (none - outside.t) / none));
  return Math.min(ISO13788.mould.value * full, outside.pressure + ISO13788.margin.value * more);
}

/** °C in the rooms in a month: as warm as they are kept, in summer as warm as the street until they are cooled. SP 50 keeps to one. */
export const insideIn = (code: CodeId, inside: number, outside: number): number =>
  code === 'ru' ? inside : Math.max(inside, Math.min(PRACTICE.summerRooms.value, outside));

/** Where it is the street that is damp all year, the tight film goes outside. */
export const isHotAndDamp = (code: CodeId, w: Weather): boolean =>
  code === 'us' && PRACTICE.hotZones.value.includes((w.zone?.[0] ?? '5') as '0');

/** A film as tight as polyethylene has no place on the room side where summers are hot and damp. */
export const isTooWarmForFilm = (code: CodeId, w: Weather): boolean =>
  code === 'us' && w.zone !== '4C' && IRC_AIR.retarder.value.includes((w.zone?.[0] ?? '5') as '4');

/** The skin of a surface inside on a cold day: how much warmer it is than it has to be, K. */
export function skinMargin(
  code: CodeId,
  part: 'wall' | 'roof' | 'ceiling' | 'floor',
  r: number,
  cold: { inside: number; design: number; month: number; pressure: number },
): { readonly spare: number; readonly ref: Ref } {
  if (code === 'ru') {
    const most = SP50.drop.value[part === 'ceiling' ? 'roof' : part];
    return { spare: most - (cold.inside - cold.design) / (r * SP50.inside.value), ref: at('sp50', SP50.drop) };
  }
  const corner = ISO13788.corner.value;
  const skin = cold.inside - ((cold.inside - cold.month) * corner) / (r - ISO6946.skin.value.side + corner);
  // the temperature at which this air would make the surface damp enough for mould
  let [low, high] = [-30, 40];
  for (let i = 0; i < 30; i++) {
    const mid = (low + high) / 2;
    if (saturation(mid) * ISO13788.mould.value < cold.pressure) low = mid;
    else high = mid;
  }
  return { spare: skin - low, ref: at('iso13788', ISO13788.mould) };
}

// ---- air

export interface Rooms {
  /** m² and m³. */
  readonly area: number;
  readonly volume: number;
  readonly people: number;
  readonly bedrooms: number;
  readonly baths: number;
  readonly toilets: number;
  /** Air comes and goes through ducts in balance. */
  readonly balanced: boolean;
}
export interface AirWant {
  /** m³/h all the time, and out of the kitchen, the baths and the toilets when they are used. */
  readonly always: number;
  readonly kitchen: number;
  readonly bath: number;
  readonly toilet: number;
  readonly refs: readonly Ref[];
}
export function airWants(code: CodeId, w: Weather | null, h: Rooms): AirWant {
  if (code === 'ru') {
    const { each, changes } = SP60.person.value;
    const { under, metre } = SP60.crowded.value;
    const isCrowded = h.people > 0 && h.area / h.people < under;
    const always = isCrowded ? metre * h.area : Math.max(each * h.people, changes * h.volume);
    return { always, ...SP55.extract.value, refs: [at('sp60', isCrowded ? SP60.crowded : SP60.person), at('sp55', SP55.extract)] };
  }
  const out = (e: { kitchen: number; bath: number; toilet: number }) => ({
    kitchen: e.kitchen * M3H,
    bath: e.bath * M3H,
    toilet: e.toilet * M3H,
  });
  if (code === 'us') {
    const { metre, bedroom } = IRC_AIR.whole.value;
    const less = h.balanced ? 1 - IRC_AIR.balanced.value : 1;
    const always = (metre * h.area + bedroom * (h.bedrooms + 1)) * M3H * less;
    return { always, ...out(IRC_AIR.extract.value), refs: [at('ircAir', IRC_AIR.whole), at('ircAir', IRC_AIR.extract)] };
  }
  if (code === 'ca') {
    const rows = NBC936.air.value;
    const always = rows[Math.min(rows.length, Math.max(1, h.bedrooms)) - 1]! * M3H;
    return { always, ...out(NBC936.extract.value), refs: [at('nbc936', NBC936.air), at('nbc936', NBC936.extract)] };
  }
  const extract = out(EN16798.extract.value);
  const rehva = at('en16798', EN16798.extract);
  const country = w && countryOf(w);
  if (country === 'Germany') {
    const [a, b, c] = DIN1946.air.value.of;
    const area = Math.max(DIN1946.air.value.least, Math.min(210, h.area));
    return { always: a * area ** 2 + b * area + c, ...extract, refs: [at('din1946', DIN1946.air), rehva] };
  }
  if (country === 'Finland') {
    const { metre, person, least } = FI1009.air.value;
    return { always: Math.max(metre * h.area, person * h.people, least) * M3H, ...extract, refs: [at('fi1009', FI1009.air), rehva] };
  }
  const { metre, person } = EN16798.air.value;
  return { always: Math.max(metre * h.area, person * h.people) * M3H, ...extract, refs: [at('en16798', EN16798.air), rehva] };
}

/** m/s in ducts that nobody hears. */
export const ductSpeed = SP60.speed.value;

/** What is asked of a recuperator here: whether there has to be one, and the least share of heat it gives back. */
export function recoveryWant(code: CodeId, w: Weather): { readonly isDue: boolean; readonly least: number; readonly ref: Ref } | null {
  if (code === 'us') {
    const { zones, share } = IECC.recovery.value;
    return { isDue: zones.includes(IECC.zones.value[usColumn(w)] as '6'), least: share, ref: at('iecc', IECC.recovery) };
  }
  if (code === 'ca') {
    const { share, deep, under } = NBC936.recovery.value;
    return { isDue: false, least: w.design < under ? Math.max(share, deep) : share, ref: at('nbc936', NBC936.recovery) };
  }
  if (code === 'eu' && countryOf(w) === 'Finland')
    return { isDue: false, least: FI1010.recovery.value, ref: at('fi1010', FI1010.recovery) };
  return null;
}
export const RECUPERATORS = ['cross', 'counter', 'membrane', 'wheel'] as const;
export type RecuperatorKind = (typeof RECUPERATORS)[number];
export interface Recuperator {
  /** Share of heat and of moisture it gives back. */
  readonly back: number;
  readonly moisture: number;
  /** °C outside under which it needs a heater before it, or ice stops it. */
  readonly ice: number;
  /** Wh of electricity for a m³ of air in and out. */
  readonly power: number;
}
/** What a recuperator of a kind usually does, until its data sheet says better. */
export function usualRecuperator(kind: RecuperatorKind): Recuperator {
  const own = RECUPERATOR.kinds.value[kind];
  return { ...own, ice: RECUPERATOR.frost.value[own.moisture ? 'moisture' : 'heat'], power: RECUPERATOR.power.value };
}

// ---- frost under a warm house

export interface FrostBoards {
  /** °C·h of frost in the coldest winters. */
  readonly index: number;
  /** mm of extruded polystyrene upright at the edge; lying round the house, and at its corners; and how far out. */
  readonly edge: number;
  readonly along: number;
  readonly corners: number;
  readonly out: number;
  readonly ref: Ref;
}
/** Boards that keep the frost from under a shallow foundation; the coldest winters are taken a good deal colder than usual. */
export function frostBoards(w: Weather): FrostBoards {
  const index = w.monthly.reduce((s, t) => s + Math.max(0, PRACTICE.spareSoil.value - t) * (365.25 / 12) * 24, 0);
  const rows = STO012.boards.value;
  const [, edge, out, along, corners] = (rows.find((r) => r[0] >= index) ?? rows.at(-1)!) as [number, number, number, number, number];
  return { index, edge: edge * 10, out: out * 1000, along: along * 10, corners: corners * 10, ref: at('sto012', STO012.boards) };
}

// ---- sun

export interface SunWant {
  /** Hours of direct sun in one room at least. */
  readonly hours: number;
  /** First and last day of the year it has to be so. */
  readonly days: readonly [number, number];
  /** The sun does not count so many hours after sunrise and before sunset, and lower than so many degrees. */
  readonly dawn: number;
  readonly low: number;
  /** With breaks it takes this many hours more, and one piece of them this long. */
  readonly broken: { readonly more: number; readonly piece: number } | null;
  readonly ref: Ref;
}
/** Null where the code does not ask for sun. */
export function sunWant(code: CodeId, lat: number): SunWant | null {
  if (code === 'ru') {
    const row = SANPIN.sun.value.find((r) => lat >= r.from)!;
    const { south, north } = SANPIN.dawn.value;
    const dawn = lat > SANPIN.sun.value[0].from ? north : south;
    return { hours: row.hours, days: [row.first, row.last], dawn, low: 0, broken: SANPIN.broken.value, ref: at('sanpin', SANPIN.sun) };
  }
  if (code !== 'eu') return null;
  const { hours, day } = EN17037.sun.value;
  return { hours: hours[0], days: [day, day], dawn: 0, low: line(EN17037.low.value, lat), broken: null, ref: at('en17037', EN17037.sun) };
}

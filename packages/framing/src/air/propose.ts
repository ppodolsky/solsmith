import type { Base } from '../generate/bases';
import { ductRules, generateDucts, type DuctOutlet, type DuctRoom, type DuctSpec, type WallVent } from '../generate/ducts';
import { spaceOf, type Space } from '../generate/space';
import { codeOf, heatPlanOf } from '../heat/report';
import type { Material } from '../materials/materials';
import type { AirWay, FramingModel, HeatPlan } from '../model/model';
import { FANS } from '@buildkit/physics';
import { flowsOn, openingsOf, situationsOf } from './flows';
import { insideOf, roomsOf, wantOf } from './report';
import { ductsOf } from './system';

/**
 * Where air should come in and leave when nobody has drawn rooms: they are taken to stand along the
 * house on both sides of a passage, by how many there are, those with water where the unit is. It is
 * a place to start from: every outlet can be moved.
 */
type Find = (id: string) => Material | undefined;
type World = Pick<FramingModel, 'items' | 'groups' | 'preset' | 'site' | 'heat' | 'land'>;

/** How long each kind of room usually is along the house, m; own estimate. */
const LONG: Readonly<Record<DuctRoom, number>> = { kitchen: 3, bath: 2.5, toilet: 1.5, bedroom: 4, living: 5 };

/** Rooms on the front side and on the back, from the end where the unit is. */
export function zonesOf(plan: Pick<HeatPlan, 'bedrooms' | 'baths' | 'toilets'>, space: Space) {
  const some = (n: number, room: DuctRoom) => Array.from({ length: n }, () => room);
  const front: DuctRoom[] = ['kitchen', 'living'];
  const back: DuctRoom[] = [...some(plan.baths, 'bath'), ...some(plan.toilets, 'toilet')];
  const sum = (list: readonly DuctRoom[]) => list.reduce((s, r) => s + LONG[r], 0);
  for (let i = 0; i < plan.bedrooms; i++) (sum(back) <= sum(front) ? back : front).push('bedroom');
  return [front, back].flatMap((list, side) => {
    const [from, whole] = [space.wall, space.length - 2 * space.wall];
    let at = 0;
    return list.map((room) => {
      const middle = at + LONG[room] / 2;
      at += LONG[room];
      const x = Math.round(from + (middle / sum(list)) * whole);
      return { room, x, y: Math.round(space.width * (side ? 0.72 : 0.28)) };
    });
  });
}

const WET: readonly DuctRoom[] = ['kitchen', 'bath', 'toilet'];
const HIGH = 2000; // mm over the floor: cold air mixes before it comes down
const APART = 500; // mm between inlets side by side

/** What to start with on a house or a container; `kind`: how it is to be aired. */
export function usualDucts(
  model: World,
  base: Base,
  find: Find,
  said: { readonly kind?: AirWay; readonly route?: DuctSpec['route'] } = {},
): DuctSpec {
  const space = spaceOf(model, base, find);
  const plain = { route: said.route ?? 'ceiling', end: 'left', outlets: [], vents: [] } as const;
  if (base.isBox) return { ...plain, kind: 'natural', vents: boxVents(space) };
  const plan = heatPlanOf(model);
  const kind = said.kind ?? plan.air;
  const rooms = roomsOf(model, space, find);
  const { want, boost } = wantOf(model, rooms, kind);
  const zones = zonesOf(plan, space);
  const asked = { kitchen: want.kitchen, bath: want.bath, toilet: want.toilet, bedroom: 0, living: 0 };
  const [wet, dry] = [zones.filter((z) => WET.includes(z.room)), zones.filter((z) => !WET.includes(z.room))];
  const all = wet.reduce((s, z) => s + asked[z.room], 0);
  const round = (v: number) => Math.round(v * 10) / 10;
  // what leaves is as much as what comes in
  const outs = wet.map((z): DuctOutlet => ({ ...z, way: 'out', flow: round((asked[z.room] * boost) / all) }));
  const ins = dry.map((z): DuctOutlet => ({ ...z, way: 'in', flow: round(boost / dry.length) }));
  if (kind === 'recuperator') return { ...plain, kind, outlets: [...outs, ...ins] };

  const inlets = (each: number): WallVent[] =>
    dry.flatMap((z) =>
      Array.from({ length: each }, (_, i): WallVent => ({
        side: z.y < space.width / 2 ? 'front' : 'back',
        along: Math.round(z.x + (i - (each - 1) / 2) * APART),
        up: Math.min(HIGH, space.lid - space.floor - 250),
        d: FANS_INLET,
      })),
    );
  if (kind === 'fans') return { ...plain, kind, outlets: outs, vents: inlets(Math.ceil(want.always / FANS.inlet.value.flow / dry.length)) };

  // by itself: wider ducts and more inlets until a calm mild day is enough
  const rules = ductRules(codeOf(model));
  const calm = situationsOf(null, insideOf(model))[0]!;
  let last: DuctSpec | undefined;
  for (const d of rules.sizes.filter((x) => x > 110 && x < 260))
    for (const each of [1, 2, 3]) {
      last = { ...plain, kind, outlets: outs.map((o) => ({ ...o, d })), vents: inlets(each) };
      const { items } = generateDucts(last, space, rules, find, 'trial', '');
      const leak = plan.leak * rooms.volume;
      const o = openingsOf({ items }, space, ductsOf(items, find), { volume: rooms.volume, leak, pitch: rooms.pitch });
      if (flowsOn(o, calm, { code: codeOf(model) }, 0).fresh >= want.always) return last;
    }
  return last!;
}
const FANS_INLET = 125; // mm: what wall inlets are made in

/** Low on one long side and high on the other, so that warm air has a way up and wind a way through: as sellers of containers advise. */
function boxVents(space: Space): readonly WallVent[] {
  const each = space.length < 9000 ? 2 : 3;
  const size = { d: 350, d2: 150 };
  const spots = Array.from({ length: each }, (_, i) => Math.round(((i + 0.5) * space.length) / each));
  const high = space.lid - space.floor - 250;
  return [
    ...spots.map((along): WallVent => ({ side: 'front', along, up: 250, ...size })),
    ...spots.map((along): WallVent => ({ side: 'back', along, up: high, ...size })),
  ];
}

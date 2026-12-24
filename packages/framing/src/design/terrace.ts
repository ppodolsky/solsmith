import { vec } from '@buildkit/geometry/vec3';
import { frameTerrace, placeTerrace, type PlacedTerrace, type TerraceChoice } from '../generate/terrace-choice';
import type { Base } from '../generate/bases';
import { openingsIn } from '../generate/terrace';
import { spread } from '../generate/layout';
import { isPad, isWood } from '../materials/materials';
import { presetOf } from '../materials/presets';
import type { FramingModel, Item, Member } from '../model/model';
import { offered } from '../model/swap';
import { posedPlan } from '../model/pose';
import { regionOf } from '../prices';
import { distinct } from './distinct';
import { plied } from './house';
import { isSizeFor, JOIST_STEPS, POST_STEPS } from './limits';
import { family, nearby, pileOptions, sizes, type OnSite } from './roof';
import type { OpenPart, OpenStep, Option, Plan } from './plan';

/** What a search may decide about a terrace: its frame and its piles; the boards, the railing and the size are the user's. */
export const TERRACE_FREE = ['joist', 'joistSpacing', 'beam', 'plies', 'beams', 'bay', 'trimmers', 'piles'] as const;

const ID = 'terrace';
/** mm between lines of beams, and between piles: at least and at most. */
const APART = { beams: [1200, 4000], piles: [900, 3000] } as const;
const MOST_PLIES = 3;

/** Everything that is open about a terrace, beside whatever is there. */
export function terracePlan(
  on: OnSite,
  start: TerraceChoice,
  base: Base | null,
  own: string | undefined,
  without: ReadonlySet<string>,
): Plan<TerraceChoice> {
  const { model, find, fixed } = on;
  const open = (f: string) => !fixed.has(f);
  const id = own ?? ID;
  // where it is does not depend on what it is made of, as long as that is as high
  const known = new Map<string, PlacedTerrace>();
  const high = (m: string) => {
    const stick = find(m);
    return stick?.kind === 'stick' ? stick.height : 0;
  };
  const place = (c: TerraceChoice): PlacedTerrace => {
    const key = `${high(c.joist)} ${high(c.beam)} ${c.piles.length}`;
    const seen = known.get(key) ?? placeTerrace(model, find, base, c, id);
    known.set(key, seen);
    return seen;
  };
  const build = (c: TerraceChoice) => frameTerrace(place(c), find, c, ID, ID);

  const { outline, spec, drop } = place(start);
  const across = spec.fields.map(({ rect: r, along }) => (along === 'x' ? r.y1 - r.y0 : r.x1 - r.x0));
  const long = spec.fields.map(({ rect: r, along }) => (along === 'x' ? r.x1 - r.x0 : r.y1 - r.y0));
  const wide = Math.max(...across) - 600;
  const lines = (apart: number) => Math.max(2, Math.ceil(wide / apart) + 1);
  const board = find(start.decking);
  const reach = (board?.kind === 'stick' && board.deck?.reach) || start.joistSpacing;
  const { units } = presetOf(model.preset);

  const isRailed = !!spec.rail && drop > spec.rail.from;
  const lowest = isRailed ? LEAST.railed : LEAST.any;
  const closest = lines(APART.beams[0]);
  const rows = Array.from({ length: Math.max(1, closest - lines(APART.beams[1]) + 1) }, (_, i) => closest - i).slice(-3);
  const bays = distinct(
    POST_STEPS[units].filter((s) => s >= APART.piles[0] && s <= APART.piles[1]),
    (s) => long.map((l) => spread(l - 600, s)[1]).join(),
  );
  const steps: OpenStep<TerraceChoice>[] = [
    { field: 'joistSpacing', values: JOIST_STEPS[regionOf(model)].filter((s) => s <= reach + 1 && s >= 250) },
    { field: 'beams', values: rows },
    { field: 'bay', values: bays },
    ...(openingsIn(spec, find) ? [{ field: 'trimmers', values: [2, 1] } as const] : []),
  ];
  const parts: OpenPart<TerraceChoice>[] = [
    {
      field: 'joist',
      shifts: ['joistSpacing', 'beams'],
      own: (items, c) => named(items, ['joist', 'fascia'], c.joist),
      options: () =>
        sizes<TerraceChoice>(
          'joist',
          family(model, find, start.joist).filter((m) => isSizeFor('joist', m) && (!isWood(m) || m.height >= lowest)),
        ),
    },
    {
      field: 'beam',
      shifts: ['joistSpacing', 'beams', 'bay'],
      own: (items, c) => named(items, ['beam'], c.beam),
      options: () =>
        sizes<TerraceChoice>(
          'beam',
          family(model, find, start.beam).filter((m) => isSizeFor('girder', m) && (!isWood(m) || m.height >= LEAST.any)),
        ),
    },
    {
      field: 'plies',
      shifts: ['joistSpacing', 'beams', 'bay'],
      plies: (c) => c.plies,
      own: (items, c) => named(items, ['beam'], c.beam),
      options: (c) => {
        const m = find(c.beam);
        return m?.kind === 'stick' ? plied<TerraceChoice>('plies', m, MOST_PLIES) : [];
      },
    },
    {
      field: 'piles',
      shifts: ['joistSpacing', 'beams', 'bay'],
      own: (items) => items.filter((i): i is Member => i.kind === 'member' && i.role === 'pile'),
      options: () =>
        isPad(find(start.piles.material))
          ? padsOn(model)
          : pileOptions<TerraceChoice>(on, start.piles.material, drop, (c, piles) => ({ ...c, piles })),
    },
  ];
  const plan = {
    origin: vec(outline.x0, outline.y0, 0),
    length: outline.x1 - outline.x0,
    width: outline.y1 - outline.y0,
    top: 0,
  };
  return {
    start,
    around: nearby(model, find, posedPlan(spec.pose, plan), without),
    steps: steps.filter((s) => open(s.field) && s.values.length),
    parts: parts.filter((p) => open(p.field)),
    build,
  };
}
/** Slabs on offer: how many go on top of each other is for the ground to say. */
const padsOn = (model: FramingModel): Option<TerraceChoice>[] =>
  offered(model)
    .filter(isPad)
    .map((material) => ({
      material,
      take: (c) => ({ ...c, piles: { material: material.id, length: material.stock[0]!, cap: null } }),
    }));
/** Lower boards than this are not laid on edge under a floor, mm; the posts of a railing are bolted to them, and want more. */
const LEAST = { any: 88, railed: 138 } as const;

const named = (items: readonly Item[], roles: readonly Member['role'][], id: string) =>
  items.filter((i): i is Member => i.kind === 'member' && roles.includes(i.role) && i.material === id);

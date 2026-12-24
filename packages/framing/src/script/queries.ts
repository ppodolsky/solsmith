import type { Json, Query } from '@buildkit/script';
import { boundsOf, itemPoints, memberLength, panelArea } from '../model/geometry';
import { roofBases } from '../generate/bases';
import { materialName } from '../materials/materials';
import type { FramingModel, Item } from '../model/model';
import { countFixings, jointRows, jointsUnder } from '../joints';
import { guideOf } from '../assembly/guide';
import { offered } from '../model/swap';
import { judge } from '../strength';
import { regulated } from '../strength/regulated';
import { asBought, protectionOf } from '../protect';
import { takeoff, withCoats, withFixings, type Takeoff } from '../order/takeoff';
import { moneyOf, sumOf, withPrices, workLines } from '../prices';
import { orderLines } from '../order/order';
import { askedByJoints, marksOf, pieceFacts, sawPlans } from '../sawing';
import { presetOf } from '../materials/presets';
import { at, thingOf, worldOf } from '../file/world';
import { finder, idsOf, some, things } from './read';
import type { Project } from './state';

type Ask = Query<Project>;
const json = (v: unknown) => JSON.parse(JSON.stringify(v ?? null)) as Json;
const round = (v: number, step = 0.01) => Math.round(v / step) / Math.round(1 / step);

const seen = (p: Project, i: Item) => {
  const group = p.model.groups.find((g) => g.id === i.group);
  const more =
    i.kind === 'member' ? { length: round(memberLength(i), 0.1) } : i.kind === 'panel' ? { area: round(panelArea(i) / 1e6) } : {};
  return { ...thingOf(i), ...(group && { group: group.name }), ...more };
};

const FASTENER = {
  screw: 'Wood screw',
  nail: 'Nail',
  bolt: 'Bolt with washers and nut',
  strap: 'Steel strap',
  clip: 'Clip for decking, with its screw',
  roofScrews: 'Roofing screws',
  sheetScrews: 'Nails or screws for sheets',
  staples: 'Staples',
};
/** Judges the roofs first when snow and wind are known: joints have to hold what that finds. */
function jointsIn(model: FramingModel) {
  const { site } = model;
  const find = finder(model);
  const isKnown = site?.snow != null && site.wind != null;
  return jointsUnder(model, find, isKnown ? judge(model, site, find, offered(model), regulated(model, find)) : []);
}

/** Everything to buy, with what fastens it and what its wood is treated with. */
function boughtFor(model: FramingModel): Takeoff {
  const wood = protectionOf(model, finder(model));
  const bought = asBought(model, finder(model), wood);
  return withFixings(withCoats(takeoff(bought.model, bought.find), wood), model.settings.fasteners ? countFixings(jointsIn(model)) : []);
}
/** How to saw what is bought, for all of its sticks. */
function sawnFor(model: FramingModel) {
  const { model: bought, find } = asBought(model, finder(model), protectionOf(model, finder(model)));
  return sawPlans(bought, find, takeoff(bought, find).sticks, askedByJoints(model, finder(model)));
}
const WORDS = { fastener: FASTENER };
const WORK_WORDS = { stick: 'Work: cutting and fixing a stick', pile: 'Work: putting a pile in' };

export const QUERIES = {
  find: {
    says: 'things, each as { id, role, material, from, to, length } or with points, area or at. What: an id, a role, the name of a group, a material, "all", { role, group, material }',
    takes: 'what',
    example: 'find("beam").filter((b) => b.length > 4000)',
    answer: (p, [what]) => json(things(p.model, what).map((i) => seen(p, i))),
  },
  count: {
    says: 'how many',
    takes: 'what',
    example: 'count({ role: "rafter", group: "Roof" })',
    answer: (p, [what]) => things(p.model, what).length,
  },
  box: {
    says: 'the room things take, in mm: { min, max, size }',
    takes: 'what',
    example: 'box("all").size',
    answer: (p, [what]) => {
      const { min, max } = boundsOf(some(p.model, what).flatMap((i) => [...itemPoints(i, finder(p.model))]))!;
      return json({ min: at(min), max: at(max), size: at({ x: max.x - min.x, y: max.y - min.y, z: max.z - min.z }) });
    },
  },
  project: {
    says: 'what there is in short: name, sizes, site, how many things of each role, groups, what generators made and with which answers, and what a roof can go on',
    takes: '',
    example: 'project()',
    answer: ({ name, model }) => {
      const roles: Record<string, number> = {};
      for (const i of model.items) roles[thingOf(i).role] = (roles[thingOf(i).role] ?? 0) + 1;
      const sizes = typeof model.preset === 'string' ? model.preset : model.preset.name;
      return json({ name, sizes, site: model.site, land: model.land?.name, things: roles, groups: model.groups.map((g) => g.name), made: model.recipes?.map(({ name: recipe, answers }) => ({ name: recipe, answers })), bases: roofBases(model).map((b) => b.name) }); // prettier-ignore
    },
  },
  world: {
    says: 'everything, as it is saved',
    takes: '',
    example: 'world().things.length',
    answer: ({ name, model }) => json(worldOf(name, model)),
  },
  materials: {
    says: 'materials on offer, or those with a word in their id or name: { id, name, kind, width, height, thickness }, in mm: the real size, not the one in the name',
    takes: 'word?',
    example: 'materials("50x")',
    answer: ({ model }, [word]) => {
      const like = typeof word === 'string' ? word.toLowerCase() : '';
      const list = offered(model).map((m) => ({
        id: m.id,
        name: materialName(m, 'en'),
        kind: m.kind,
        ...(m.kind === 'stick' ? { width: m.width, height: m.height, lengths: m.stock } : {}),
        ...('thickness' in m && { thickness: m.thickness }),
      }));
      return json(list.filter((m) => `${m.id} ${m.name}`.toLowerCase().includes(like)));
    },
  },
  usual: {
    says: 'the usual sizes and spacings of the project, in mm',
    takes: '',
    example: 'usual().rafterSpacing',
    answer: ({ model }) => json(presetOf(model.preset).defaults),
  },
  order: {
    says: 'what to buy: { name, length, count, unit, volume, area, mass, total }, `litres` of a can: `length` in mm, `volume` in m³, `area` in m², `mass` in kg, whatever the units of the project are',
    takes: '',
    example: 'order().map((l) => l.name + " " + l.count)',
    answer: ({ model }) =>
      json(
        orderLines(boughtFor(model), 'en', WORDS, model.settings.prices).map(({ name, length, litres, count, unit, volume, area, mass, total }) => ({ name, length, litres, count, unit, volume, area, mass, total })), // prettier-ignore
      ),
  },
  cost: {
    says: 'what all of it comes to, with the work of putting up sticks and piles: { total, money, about, withoutPrice, lines: [{ name, length, count, total, usual }] }. By the prices of the project, and where there is none by what is `usual` in the country of the preset: then the total is only `about` right; `usual` is who says so, or "estimate". The total is without what nobody has a price for. A price of your own: price({ "work": { value: 1000, per: "pcs" } })',
    takes: '',
    example: 'cost().total',
    answer: ({ model }) => {
      const bought = boughtFor(model);
      const lines = [...orderLines(bought, 'en', WORDS), ...workLines(bought, WORK_WORDS, 'en')];
      const cost = sumOf(withPrices(lines, model, finder(model)));
      const nameOf = (id: string) => lines.find((l) => l.id === id)!.name;
      return json({
        total: round(cost.total, 1),
        money: moneyOf(model),
        ...(cost.isAbout && { about: true }),
        ...(cost.missing.length && { withoutPrice: [...new Set(cost.missing.map(nameOf))] }),
        lines: cost.lines.map(({ name, priceKey, length, count, total, usual }) => ({
          ...{ name, price: priceKey, length, count, total: total && round(total) },
          ...(usual && { usual: usual.by === 'estimate' ? 'estimate' : usual.clause }),
        })),
      });
    },
  },
  cuts: {
    says: 'the cutting map, by material: { material, pieces, sticks }. Pieces of one shape have one mark: { mark, count, length, near, far, angles, cutouts, things }, `length` from tip to tip, `near` and `far` along the two edges of the larger face, angles in degrees from square, above 0 where the far edge reaches further; cutouts { kind, face, edge, from, to, deep } along their edge from its start. Sticks sawn alike: { stock, count, pieces, lines, rest }, lines { at, angle, side } along the near edge from one end, the blade goes "beyond" or "before" the line; mm',
    takes: '',
    example: 'cuts()[0].pieces.map((p) => p.mark + " " + p.length + " × " + p.count)',
    answer: ({ model }) =>
      json(
        sawnFor(model).map(({ material, kinds, sticks }) => ({
          material: material.id,
          pieces: kinds.map((k) => {
            const { length, near, far, cutouts } = pieceFacts(k);
            return {
              ...{ mark: k.mark, count: k.ids.length, length: round(length), near: round(near), far: round(far), angles: k.angles },
              cutouts: cutouts.map(({ cutout: { kind, face }, edge, from, to, deep }) => ({ kind, face, edge, from: round(from), to: round(to), deep: round(deep) })), // prettier-ignore
              things: k.ids,
            };
          }),
          sticks: sticks.map(({ stock, ids, pieces, lines, rest }) => ({
            ...{ stock, count: ids.length, pieces: pieces.map((p) => p.kind.mark), rest: round(rest) },
            lines: lines.map((l) => ({ ...l, at: round(l.at) })),
          })),
        })),
      ),
  },
  joints: {
    says: 'how sticks are fastened to each other, the same ones together: { kind, places, by, d, length, count or every, force, holds, state }; `d`, `length` and `every` in mm, forces in kN, "weak" does not hold, "uncounted" cannot be relied on against the force',
    takes: 'what?',
    example: 'joints("rafter").filter((j) => j.state === "weak")',
    answer: ({ model }, [what]) => {
      const ids = what === undefined ? null : idsOf(things(model, what));
      const all = jointsIn(model).filter(({ joint: j }) => !ids || ids.has(j.first.id) || (j.second && ids.has(j.second.id)));
      return json(
        jointRows(all).map(({ kind, fixing: { count, every, ...f }, joints: [one, ...more] }) => ({
          kind,
          places: more.length + 1,
          ...f,
          ...(every ? { every } : { count }),
          ...(one!.force !== null && { force: round(one!.force) }),
          ...(one!.holds !== null && { holds: round(one!.holds) }),
          state: one!.state,
        })),
      );
    },
  },
  guide: {
    says: 'how to build it, step by step in order: { step, things, pieces, fixings, facts }; facts are sizes to keep in mm, `pitch` in degrees, `metres` of pipe, soil to `cut` and `fill` in m³, the pressure to test pipes with in `bar`, and for treating wood its area in m², hours, °C and years',
    takes: '',
    example: 'guide().map((s) => s.step)',
    answer: ({ model }) =>
      json(
        guideOf(model, finder(model), jointsIn(model), marksOf(sawnFor(model))).map((s) => ({
          step: s.kind,
          things: s.ids.length,
          pieces: s.pieces,
          fixings: jointRows(s.joints).map((r) => ({ kind: r.kind, places: r.joints.length, ...r.fixing })),
          facts: s.facts,
        })),
      ),
  },
  check: {
    says: 'whether roofs, floors and ceilings hold, for each: state "go", "no" or "unclear", how much of what is allowed each part uses (above 1 fails), what would do instead, what is in doubt, and what the site still has to tell',
    takes: '',
    example: 'check()[0].state',
    answer: ({ model }) => {
      const { site } = model;
      if (site?.snow == null || site.wind == null) return json([{ state: 'unclear', wants: ['site({ code, snow, wind })'] }]);
      const find = finder(model);
      return json(
        judge(model, site, find, offered(model), regulated(model, find)).flatMap(({ v, r }) =>
          v
            ? [
                {
                  surface: r.surface.use === 'loft' ? 'ceiling' : r.subject,
                  state: v.state,
                  parts: v.parts.map((x) => ({
                    role: x.kind,
                    material: x.material,
                    count: x.count,
                    use: round(x.use),
                    worst: x.id,
                    fails: x.checks.filter((c) => c.use > 1).map((c) => c.kind),
                    ...(x.better && { better: x.better }),
                    ...(x.closer && { closer: Math.floor(x.closer) }),
                    ...(x.longer && { longer: x.longer }),
                  })),
                  doubts: v.doubts.map((d) => ({ what: d.code, things: d.ids.slice(0, 5) })),
                  needs: v.needs.map((n) => ({ ...n, down: round(n.down), up: round(n.up) })),
                  wants: v.wants,
                },
              ]
            : [],
        ),
      );
    },
  },
} as const satisfies Readonly<Record<string, Ask>>;

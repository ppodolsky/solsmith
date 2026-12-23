import type { Json, Query } from '@buildkit/script';
import { boundsOf, itemPoints, memberLength, panelArea } from '../geometry';
import { roofBases } from '../generate/start';
import { materialName } from '../materials';
import type { Item } from '../model';
import { offered } from '../swap';
import { judge } from '../strength';
import { regulated } from '../regulated';
import { takeoff } from '../takeoff';
import { orderLines } from '../order';
import { presetOf } from '../presets';
import { at, thingOf, worldOf } from '../world';
import { finder, some, things } from './read';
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
    says: 'the room things take: { min, max, size }',
    takes: 'what',
    example: 'box("all").size',
    answer: (p, [what]) => {
      const { min, max } = boundsOf(some(p.model, what).flatMap((i) => [...itemPoints(i, finder(p.model))]))!;
      return json({ min: at(min), max: at(max), size: at({ x: max.x - min.x, y: max.y - min.y, z: max.z - min.z }) });
    },
  },
  project: {
    says: 'what there is in short: name, sizes, site, how many things of each role, groups, and what a roof can go on',
    takes: '',
    example: 'project()',
    answer: ({ name, model }) => {
      const roles: Record<string, number> = {};
      for (const i of model.items) roles[thingOf(i).role] = (roles[thingOf(i).role] ?? 0) + 1;
      const sizes = typeof model.preset === 'string' ? model.preset : model.preset.name;
      return json({ name, sizes, site: model.site, land: model.land?.name, things: roles, groups: model.groups.map((g) => g.name), bases: roofBases(model).map((b) => b.name) }); // prettier-ignore
    },
  },
  world: {
    says: 'everything, as it is saved',
    takes: '',
    example: 'world().things.length',
    answer: ({ name, model }) => json(worldOf(name, model)),
  },
  materials: {
    says: 'materials on offer, or those with a word in their id or name: { id, name, kind, width, height }',
    takes: 'word?',
    example: 'materials("50x")',
    answer: ({ model }, [word]) => {
      const like = typeof word === 'string' ? word.toLowerCase() : '';
      const list = offered(model).map((m) => ({
        id: m.id,
        name: materialName(m, 'en'),
        kind: m.kind,
        ...(m.kind === 'stick' ? { width: m.width, height: m.height, lengths: m.stock } : {}),
      }));
      return json(list.filter((m) => `${m.id} ${m.name}`.toLowerCase().includes(like)));
    },
  },
  usual: {
    says: 'the usual sizes and spacings of the project',
    takes: '',
    example: 'usual().rafterSpacing',
    answer: ({ model }) => json(presetOf(model.preset).defaults),
  },
  order: {
    says: 'what to buy: { name, length, count, unit, volume, area, mass, total }',
    takes: '',
    example: 'order().map((l) => l.name + " " + l.count)',
    answer: ({ model }) => {
      const fastener = {
        roofScrews: 'Roofing screws',
        sheetScrews: 'Screws for sheets',
        frameScrews: 'Screws for the frame',
        staples: 'Staples',
      };
      const lines = orderLines(takeoff(model, finder(model)), 'en', { fastener }, model.settings.prices);
      return json(
        lines.map(({ name, length, count, unit, volume, area, mass, total }) => ({ name, length, count, unit, volume, area, mass, total })),
      );
    },
  },
  check: {
    says: 'whether roofs hold, for each: state "go", "no" or "unclear", how much of what is allowed each part uses (above 1 fails), what would do instead, what is in doubt, and what the site still has to tell',
    takes: '',
    example: 'check()[0].state',
    answer: ({ model }) => {
      const { site } = model;
      if (!site || site.snow == null || site.wind == null) return json([{ state: 'unclear', wants: ['site({ code, snow, wind })'] }]);
      const find = finder(model);
      return json(
        judge(model, site, find, offered(model), regulated(model, find)).flatMap(({ v, r }) =>
          v
            ? [
                {
                  surface: r.subject,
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

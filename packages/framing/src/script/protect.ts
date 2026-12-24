import { EN335 } from '@buildkit/norms';
import { ScriptError, type Json, type Query } from '@buildkit/script';
import { readProtect } from '../file/file';
import { DEFAULT_PROTECT, INSIDE, OUTSIDE, TREATMENTS } from '../protect/plan';
import { isGuarded, protectionOf } from '../protect/report';
import { checked, finder, idsOf, oneOf, optionsOf, some, things } from './read';
import { change, type Project, type Verbs } from './state';

/** What is said and asked about the protection of wood. */

const list = (all: readonly string[]) => all.map((x) => `"${x}"`).join(' | ');

export const PROTECT = {
  protect: {
    says: 'protects and finishes all wood by where it stands, which is worked out: what it is treated with, what is ordered, and when it is done. `outside`: the grain is visible, under a colour, or the wood goes grey; `inside`: bare, clear or white; `fire`: rafters and battens against fire too. `of` and `with` give some pieces something else, `with: null` the usual again. null: no wood is treated, nothing of it is ordered',
    takes: `{ outside?: ${list(OUTSIDE)}, inside?: ${list(INSIDE)}, fire? } | { of: what, with: ${list(TREATMENTS)} | null } | null`,
    example: 'protect({ outside: "visible", inside: "bare" })',
    run: (p, [given]) => {
      if (given === null) {
        const { protect: _, ...model } = p.model;
        return { ...p, model };
      }
      const { of, with: chosen, ...o } = optionsOf(given, ['outside', 'inside', 'fire', 'of', 'with']);
      if (o.outside !== undefined) oneOf(o.outside, OUTSIDE, 'outside');
      if (o.inside !== undefined) oneOf(o.inside, INSIDE, 'inside');
      if ((of === undefined) !== (chosen === undefined)) throw new ScriptError('`of` and `with` go together');
      const old = p.model.protect ?? DEFAULT_PROTECT;
      const own = of === undefined ? old.own : chosenFor(p, old.own, of, chosen ?? null);
      return change(p, { protect: checked(() => readProtect({ ...old, ...o, own })) });
    },
  },
} as const satisfies Verbs;

function chosenFor(p: Project, old: Readonly<Record<string, string>> = {}, of: Json, chosen: Json): Readonly<Record<string, string>> {
  const find = finder(p.model);
  const wood = some(p.model, of).filter((i) => isGuarded(i, find));
  if (!wood.length) throw new ScriptError('none of these is of wood');
  const ids = idsOf(wood);
  const rest = Object.entries(old).filter(([id]) => !ids.has(id));
  if (chosen === null) return Object.fromEntries(rest);
  const t = oneOf(chosen, TREATMENTS, 'with');
  return Object.fromEntries([...rest, ...[...ids].map((id) => [id, t] as const)]);
}

type Ask = Query<Project>;
const round = (v: number, d = 1) => Math.round(v * 10 ** d) / 10 ** d;

export const PROTECT_QUERIES = {
  protection: {
    says: 'where wood stands and what it gets, alike pieces together: `use` is the class of EN 335 and `why` what puts it there, `above` mm to the ground, `under` what goes on first (or that it is bought treated, to `grade`), `outside` and `inside` the finish, `asked` the clause that wants it; `coats` in m² and litres, years to `renew`, and what is wrong. `on` is false when nothing of this is done',
    takes: 'what?',
    example: 'protection("post").groups.map((g) => g.why)',
    answer: ({ model }, [what]) => {
      const p = protectionOf(model, finder(model));
      const ids = what === undefined ? null : idsOf(things(model, what));
      const own = (list: readonly string[]) => (ids ? list.filter((id) => ids.has(id)) : list);
      return JSON.parse(
        JSON.stringify({
          on: p.on,
          groups: p.groups.flatMap((g) => {
            const mine = own(g.ids);
            if (!mine.length) return [];
            const grade = g.base === 'pressure' ? { grade: g.grade.en } : {};
            const asked = g.asked && `${g.asked.doc} ${g.asked.clause}`;
            return [{ use: g.use, means: EN335.means.value[g.use], why: g.why, above: Math.round(g.above), roles: g.roles, things: mine.length, under: g.base, ...grade, outside: g.out, inside: g.in, asked }]; // prettier-ignore
          }),
          coats: p.coats.map((c) => ({ what: c.id, coats: c.coats, area: round(c.area), litres: round(c.volume * 1000), cans: c.cans })),
          renew: p.renewals,
          problems: p.problems.flatMap((x) =>
            own(x.ids).length ? [{ ...x, ids: own(x.ids).slice(0, 5), things: own(x.ids).length }] : [],
          ),
        }),
      ) as Json;
    },
  },
} satisfies Record<string, Ask>;

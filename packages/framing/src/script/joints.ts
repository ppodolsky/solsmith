import { DoneWith, ScriptError, type Json, type Query } from '@buildkit/script';
import { FIXERS, JOINT_KINDS, jointRows, jointsUnder, WAYS, type Fixed, type JointKind, type JointSpecs } from '../joints';
import { JointTrial, type JointWay } from '../design';
import { readJoints } from '../file/file';
import { CONNECTORS } from '../materials/connectors';
import type { FramingModel } from '../model/model';
import { offered } from '../model/swap';
import { judge, type Judged } from '../strength';
import { regulated } from '../strength/regulated';
import { checked, finder, idsOf, oneOf, optionsOf, things } from './read';
import type { Project, Verbs } from './state';

/** Verbs and questions about how sticks are fastened to each other. */

const json = (v: unknown) => JSON.parse(JSON.stringify(v ?? null)) as Json;
const round = (v: number) => Math.round(v * 100) / 100;

/** The roofs and floors judged, when snow and wind are known: joints have to hold what that finds. */
function judgedIn(model: FramingModel): readonly Judged[] {
  const { site } = model;
  const find = finder(model);
  return site?.snow != null && site.wind != null ? judge(model, site, find, offered(model), regulated(model, find)) : [];
}
export const jointsIn = (model: FramingModel): Fixed[] => jointsUnder(model, finder(model), judgedIn(model));
const trialOf = (model: FramingModel) => new JointTrial(model, finder(model), judgedIn(model));

/** The project with its joints made that way; those that are as usual say nothing. */
function withJoints(p: Project, given: unknown): Project {
  const joints = checked(() => readJoints(given));
  const { joints: _, ...model } = p.model;
  return { ...p, model: { ...model, ...(Object.keys(joints).length && { joints }) } };
}
const kindIn = (v: Json | undefined): JointKind => oneOf(v, JOINT_KINDS, 'the kind of joint');
const FIT = CONNECTORS.map((c) => c.id);

export const JOINT_VERBS = {
  joint: {
    says: 'how all joints of a kind are fastened: Ø and length in mm, `count` in each, `every` mm along; `by: "connector"` takes the hanger, angle, tie, cap or shoe that fits and holds, or the `part` you name (ways() tells which); `cut` says whether a stick is sawn to sit on what bears it; what is left out is worked out, null makes them as usual again',
    takes: `"${JOINT_KINDS.join('" | "')}", { by?: "${FIXERS.join('" | "')}", d?, length?, count?, every?, part?, cut? } | null`,
    example: 'joint("rafter", { by: "screws", d: 8, count: 3 })',
    run: (p, [kind, given]) => {
      const k = kindIn(kind);
      const { [k]: _, ...others } = p.model.joints ?? {};
      const o = given === null ? {} : optionsOf(given, ['by', 'd', 'length', 'count', 'every', 'part', 'cut']);
      if (o.by !== undefined) oneOf(o.by, WAYS[k], `a ${k} joint is made with, and that`);
      if (o.part !== undefined) oneOf(o.part, FIT, 'a connector');
      return withJoints(p, Object.keys(o).length ? { ...others, [k]: o } : others);
    },
  },
  join: {
    says: 'makes joints the best way: what holds the forces, then what costs least with the work; one kind or "all". Answers with what it changed. The history keeps what came out, so that it stays when prices change',
    takes: '"all" | a kind of joint, { [kind]: options of joint() }?',
    example: 'join("all")',
    run: (p, [what = 'all', made]) => {
      if (made !== undefined) {
        const specs = optionsOf(made, JOINT_KINDS);
        const all: Readonly<Record<string, unknown>> = { ...p.model.joints, ...specs };
        return withJoints(p, Object.fromEntries(Object.entries(all).filter(([, v]) => v !== null)));
      }
      const kinds = what === 'all' ? undefined : [kindIn(what)];
      const now: JointSpecs = p.model.joints ?? {};
      const best = trialOf(p.model).best(kinds);
      const isSame = (k: JointKind) => JSON.stringify(best[k] ?? null) === JSON.stringify(now[k] ?? null);
      const changed = json(Object.fromEntries(JOINT_KINDS.filter((k) => !isSame(k)).map((k) => [k, best[k] ?? null])));
      return new DoneWith<Project>(withJoints(p, best), changed, [what, changed]);
    },
  },
} satisfies Verbs;

const said = (f: Fixed) => {
  const { count, every, part, ...fixing } = f.fixing;
  return {
    ...fixing,
    ...(part && { part }),
    ...(every ? { every } : { count }),
    ...(f.force !== null && { force: round(f.force) }),
    ...(f.holds !== null && { holds: round(f.holds) }),
    state: f.state,
  };
};
/** The deepest thing sawn for some joints. */
function cutOf(all: readonly Fixed[]) {
  const cuts = all.flatMap(({ cut }) => cut ?? []);
  if (!cuts.length) return {};
  const { kind, deep, most, isMade } = cuts.reduce((p, q) => (q.deep > p.deep ? q : p));
  return { cut: { kind, deep: round(deep), ...(most && { most: round(most.value), clause: most.ref.clause }), made: isMade } };
}
const wayIn = ({ spec, by, joints, bad, price }: JointWay) => ({
  ...said(joints[0]!),
  by,
  options: spec,
  holds: joints.length - bad,
  of: joints.length,
  ...(price !== null && { cost: Math.round(price) }),
});

export const JOINT_QUERIES = {
  joints: {
    says: 'how sticks are fastened to each other, the same ones together: { kind, places, by, part, d, length, count or every, force, holds, state, cut }; `d`, `length` and `every` in mm, forces in kN, "weak" does not hold, "uncounted" cannot be relied on against the force; `cut` is what is sawn out of a stick there, how `deep` and how deep the code lets it, `most`, in mm',
    takes: 'what?',
    example: 'joints("rafter").filter((j) => j.state === "weak")',
    answer: ({ model }, [what]) => {
      const ids = what === undefined ? null : idsOf(things(model, what));
      const all = jointsIn(model).filter(({ joint: j }) => !ids || ids.has(j.first.id) || (j.second && ids.has(j.second.id)));
      return json(jointRows(all).map((r) => ({ kind: r.kind, places: r.joints.length, ...said(r.joints[0]!), ...cutOf(r.joints) })));
    },
  },
  ways: {
    says: 'the ways to make a kind of joint, or every kind there is: { kind, best, why, better, ways: [{ by, options, holds, of, cost, … }] }; `options` go to joint(), `holds` counts the joints of them that do, `cost` is parts and work; `better` says whether the best one is worth changing to',
    takes: 'kind?',
    example: 'ways("rafter").ways.map((w) => w.by)',
    answer: ({ model }, [kind]) => {
      const trial = trialOf(model);
      const told = (k: JointKind) => {
        const found = trial.ways(k);
        if (!found) return null;
        const { ways, best, why, isBetter } = found;
        return { kind: k, best: best.by, why, better: isBetter, ways: ways.map(wayIn) };
      };
      if (kind === undefined) return json(trial.kinds.map(told));
      const one = told(kindIn(kind));
      if (!one) throw new ScriptError(`there is no joint of that kind here: ${trial.kinds.join(', ') || 'none at all'}`);
      return json(one);
    },
  },
} satisfies Readonly<Record<string, Query<Project>>>;

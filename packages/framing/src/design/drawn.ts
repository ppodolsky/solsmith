import { isPileMaterial, type StickMaterial } from '../materials/materials';
import { cutLength, isUpright, memberLength } from '../model/geometry';
import type { FramingModel, Item, Member, Role } from '../model/model';
import type { Trial } from '../strength';
import { Frame } from './frame';
import { spansRafters, isSizeFor, type Duty } from './limits';
import type { Find } from './measure';
import type { OpenPart, Plan } from './plan';
import { family } from './roof';

/**
 * What is open about things that nobody made as a whole: what each kind of stick is made of. Where
 * they are, how many and how long is as it was drawn.
 */

/** The material of every kind of stick, by the name of the kind. */
export type DrawnChoice = Readonly<Record<string, string>>;

/** Why something is not looked at: nothing says what loads it, it is longer than anything that is sold, it is a pile, or it is too slight for the codes to follow. */
export type LeftWhy = 'unloaded' | 'long' | 'pile' | 'slight';
export const nothingLeft = (): Record<LeftWhy, string[]> => ({ unloaded: [], long: [], pile: [], slight: [] });

const SLIGHT: ReadonlySet<Role> = new Set(['batten', 'counterBatten', 'fascia']);
const BLOCK = 500; // mm; what is shorter fills a gap
/** Why a stick that no load was followed to stays as it is. */
export function whyLeft({ role, start, end }: Member): LeftWhy {
  if (role === 'pile') return 'pile';
  return SLIGHT.has(role) || memberLength({ start, end }) < BLOCK ? 'slight' : 'unloaded';
}

export interface Drawn {
  /** Null when nothing of it can be of another size. */
  readonly plan: Plan<DrawnChoice> | null;
  readonly left: Readonly<Record<LeftWhy, readonly string[]>>;
  /** What a choice makes the sticks that are open of, for `refitted`. */
  materials: (choice: DrawnChoice) => ReadonlyMap<string, string>;
}

const DUTY: Readonly<Partial<Record<Role, Duty>>> = {
  ...{ rafter: 'rafter', ridge: 'rafter', tie: 'rafter', beam: 'beam', post: 'post', stud: 'stud', header: 'header', joist: 'joist' },
  ...{ batten: 'batten', counterBatten: 'batten', plate: 'stud', sill: 'stud' },
};
const FLAT = 0.03; // rise by run: what is steeper is a rafter

/** What a stick does: by its name, or else by the way it goes. */
function dutyOf(m: Member, frame: Frame): Duty {
  const said = DUTY[m.role] ?? (isUpright(m) ? 'post' : Math.abs(frame.slopeOf(m.id)) > FLAT ? 'rafter' : 'beam');
  if (said !== 'batten' && frame.isTurned(m.id)) return 'stud';
  return said === 'beam' && frame.isPly(m.id) ? 'girder' : said;
}

/** Beams along different lines bear different loads: each line is of its own size, unless there are more of them than this. */
const LINES = 6;

/** A stick that has something on it, and what it may be swapped for. */
interface Open {
  readonly m: Member;
  readonly material: StickMaterial;
  readonly duty: Duty;
}
/** Sticks that are alike in everything that says what they may be made of. */
interface Kind {
  readonly name: string;
  readonly material: StickMaterial;
  readonly duty: Duty;
  readonly keepsWidth: boolean;
  readonly keepsHeight: boolean;
  readonly ids: Set<string>;
  span: number;
}

function kindsOf(sticks: readonly Open[], frame: Frame): readonly Kind[] {
  const nameOf = ({ m, material, duty }: Open) => `${m.role} ${duty} ${material.id}`;
  const lines = new Map<string, Set<string>>();
  for (const s of sticks) lines.set(nameOf(s), (lines.get(nameOf(s)) ?? new Set()).add(frame.lineOf(s.m.id)));
  const kinds = new Map<string, Kind>();
  for (const s of sticks) {
    const { material, duty } = s;
    const { id } = s.m;
    const { width: keepsWidth, height: keepsHeight } = frame.kept(id);
    const hasOwn = (duty === 'beam' || duty === 'girder') && lines.get(nameOf(s))!.size <= LINES;
    const more = [hasOwn && frame.lineOf(id), frame.isTurned(id) && 'flat', keepsWidth && 'wide', keepsHeight && 'high'];
    const name = [nameOf(s), ...more.filter(Boolean)].join(' ');
    const kind = kinds.get(name) ?? { name, material, duty, keepsWidth, keepsHeight, ids: new Set<string>(), span: 0 };
    kinds.set(name, kind);
    kind.ids.add(id);
    kind.span = Math.max(kind.span, frame.spanOf(id));
  }
  return [...kinds.values()];
}

/** What is open about some things in a model, by a trial of it as it is. */
export function drawnPlan(model: FramingModel, find: Find, ids: ReadonlySet<string>, trial: Trial): Drawn {
  const frame = new Frame(model, find);
  const left = nothingLeft();
  const sticks: Open[] = [];
  for (const m of model.items) {
    if (m.kind !== 'member' || !ids.has(m.id)) continue;
    const material = find(m.material);
    if (!material || isPileMaterial(material) || m.role === 'pile') left.pile.push(m.id);
    else if (material.kind !== 'stick' || material.coil || trial.use(m.id, material) === undefined || !frame.stick(m.id))
      left[whyLeft(m)].push(m.id);
    else if (cutLength(m, material) > Math.max(...material.stock) + 1) left.long.push(m.id);
    else sticks.push({ m, material, duty: dutyOf(m, frame) });
  }
  const kinds = kindsOf(sticks, frame);
  const parts = kinds.flatMap((k): OpenPart<DrawnChoice>[] => {
    const options = family(model, find, k.material.id)
      .filter(
        (m) =>
          m.id === k.material.id ||
          (isSizeFor(k.duty, m) &&
            (!k.keepsWidth || Math.abs(m.width - k.material.width) < 1) &&
            (!k.keepsHeight || Math.abs(m.height - k.material.height) < 1) &&
            (k.duty !== 'batten' || spansRafters(m, k.span))),
      )
      .map((material) => ({ material, take: (c: DrawnChoice): DrawnChoice => ({ ...c, [k.name]: material.id }) }));
    if (options.length < 2) return [];
    return [
      {
        field: k.name,
        isByCustom: k.duty === 'batten',
        own: (items) => items.filter((i): i is Member => i.kind === 'member' && k.ids.has(i.id)),
        options: () => options,
      },
    ];
  });
  const open = kinds.filter((k) => parts.some((p) => p.field === k.name));
  const materials = (c: DrawnChoice) => new Map(open.flatMap((k) => [...k.ids].map((id) => [id, c[k.name] ?? k.material.id] as const)));
  if (!open.length) return { plan: null, left, materials };
  const among = frame.withCarriers(open.flatMap((k) => [...k.ids]));
  const built = new Map<string, readonly Item[]>();
  return {
    left,
    materials,
    plan: {
      start: Object.fromEntries(open.map((k) => [k.name, k.material.id])),
      steps: [],
      parts,
      around: { ...model, items: model.items.filter((i) => !among.has(i.id)) },
      build: (c) => {
        const key = open.map((k) => c[k.name]).join();
        const items = built.get(key) ?? frame.refitted(known(materials(c), find), among);
        built.set(key, items);
        return { items, notes: [] };
      },
    },
  };
}

const known = (materials: ReadonlyMap<string, string>, find: Find): ReadonlyMap<string, StickMaterial> =>
  new Map(
    [...materials].flatMap(([id, name]) => {
      const m = find(name);
      return m?.kind === 'stick' ? [[id, m] as const] : [];
    }),
  );

/** A model with some sticks made of something else, and what they lie on and what lies on them still meeting. Throws `SpecError` when that cannot be. */
export function refitted(model: FramingModel, find: Find, materials: ReadonlyMap<string, string>): FramingModel {
  const now = new Map(new Frame(model, find).refitted(known(materials, find)).map((m) => [m.id, m]));
  return { ...model, items: model.items.map((i) => now.get(i.id) ?? i) };
}

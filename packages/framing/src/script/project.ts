import { GROUND_WATER, SOILS } from '@buildkit/physics';
import { ScriptError, type Command, type Json } from '@buildkit/script';
import { CODE_IDS, CODES, emptySite, type CodeId } from '@buildkit/norms';
import { JOINT_KINDS, WAYS } from '../joints';
import {
  BY_HAND,
  ON_POSTS,
  IN_SI,
  PLACED,
  sideAsPlace,
  WORKED_OUT,
  readJoints,
  readMaterial,
  readPreset,
  readSettings,
  readSite,
  siteInSi,
} from '../file/file';
import type { FramingModel, LoadSite, Price } from '../model/model';
import { PILE_CAP, takesCap, usualRoof } from '../generate/start';
import { isBuiltIn, presetOf, usualCode, type BuiltInId, type OwnPreset } from '../materials/presets';
import { withPreset } from '../model/swap';
import { modelOf } from '../file/world';
import { checked, finder, oneOf, optionsOf, textOf, type Given } from './read';
import { SAFETY, withoutOwnSafety } from '../strength';
import { change, type Verbs } from './state';
import { safetyIn } from './worked';

/** Verbs about the project as a whole: its code, materials and prices. */

/** A command as older versions recorded it, saying the same today. What it means may depend on the project before it. */
export const commandNow = (c: Command, before: FramingModel, version: number): Command =>
  asLost(asPlaced(asUsual(version < IN_SI ? inSi(c, before, version) : c, version), before, version), version);

/** What was changed by hand went when something was made again. */
function asLost(c: Command, version: number): Command {
  if (version >= BY_HAND || c.do !== 'remake') return c;
  const [what = null, given] = c.args;
  return { ...c, args: [what, { ...(given as Given | undefined), edits: 'drop' }] };
}

/** What a command is told first, when that is a list of choices; and the command told something else. */
function choicesOf(c: Command) {
  const [given = {}, ...rest] = c.args;
  if (given === null || typeof given !== 'object' || Array.isArray(given)) return null;
  return { o: given as Given, now: (args: unknown): Command => ({ ...c, args: [args as Json, ...rest] }) };
}
const HAD_USUAL_SIZES: readonly string[] = ['roof', 'house', 'piles'];
/** Decks had piles of their own beside posts, and all piles stood as near to others as there was room for. */
const BEFORE_POSTS: Readonly<Partial<Record<string, Given>>> = { terrace: { onPosts: false, pilesApart: 0 }, roof: { pilesApart: 0 } };
/** Sizes that nobody had said were the usual ones, before they were worked out for the loads. */
function asUsual(c: Command, version: number): Command {
  const usual: Given = {
    ...(version < ON_POSTS && BEFORE_POSTS[c.do]),
    ...(version < WORKED_OUT && HAD_USUAL_SIZES.includes(c.do) && { safety: null }),
  };
  const said = Object.keys(usual).length ? choicesOf(c) : null;
  return said ? said.now({ ...usual, ...said.o }) : c;
}
/** Things stayed where they were when what they were made for went, and a canopy had a side. */
function asPlaced(c: Command, before: FramingModel, version: number): Command {
  if (version >= PLACED) return c;
  const [what = null, by = null, about = null] = c.args;
  if (c.do === 'move') return { ...c, args: [what, by, { loose: true }] };
  if (c.do === 'turn') return { ...c, args: [what, by ?? 1, about, { loose: true }] };
  if (c.do === 'roof') {
    const said = choicesOf(c);
    if (said?.o.canopySide === undefined) return c;
    const { shape, sides } = usualRoof(before, finder(before));
    const { shape: _, sides: left, ...now } = sideAsPlace({ shape, sides, ...said.o }) as Given;
    return said.now({ ...now, ...(said.o.shape !== undefined && { shape: said.o.shape }), ...(left !== sides && { sides: left }) });
  }
  return c.do === 'remake' ? remadeOnSide(c, before) : c;
}
function remadeOnSide(c: Command, before: FramingModel): Command {
  const [what, given] = c.args;
  const made = before.groups.find((g) => g.made?.by === 'roof' && (g.id === what || g.name === what))?.made;
  if (!made || typeof given !== 'object' || given === null || Array.isArray(given)) return c;
  const { canopySide, ...o } = given as Given;
  const { place, ...now } = made.with as Given;
  const wasFront = !!place;
  if (!wasFront && canopySide !== 'front') return canopySide === undefined ? c : { ...c, args: [what!, o] };
  // as that version had it, with what was said then
  const old = wasFront && now.right != null ? { ...now, sides: now.right, right: now.sides } : now;
  const next = sideAsPlace({ ...old, ...o, canopySide: canopySide ?? 'front' }) as Given;
  const { sides = null, right = null } = next;
  return { ...c, args: [what!, { ...o, sides, right, place: next.place ?? null }] };
}
/** Snow and wind in SI units, and plates of piles as wide as they were in the USA. */
function inSi(c: Command, before: FramingModel, version: number): Command {
  const said = choicesOf(c);
  if (!said) return c;
  const { o, now } = said;
  if (c.do === 'site') return now(siteInSi(o, o.code ?? before.site?.code ?? usualCode(before.preset), version));
  const { units, defaults } = presetOf(before.preset);
  if (units === 'mm' || !takesCap(finder(before)(defaults.pile))) return c;
  if (c.do === 'piles') return now({ cap: PILE_CAP.mm, ...o });
  if (c.do === 'roof' && o.piles !== null) return now({ ...o, piles: { cap: PILE_CAP.mm, ...(o.piles as Given | undefined) } });
  return c;
}

export const PROJECT = {
  sizes: {
    says: 'whose standard sizes to use; `swap` also changes every part to the nearest size sold there',
    takes: '"ru" | "eu" | "uk" | "us" | "ca" | "au", { swap? }',
    example: 'sizes("us", { swap: true })',
    run: (p, [preset, given]) => {
      const to: BuiltInId | OwnPreset = isBuiltIn(preset) ? preset : checked(() => readPreset(preset));
      return { ...p, model: withPreset(p.model, to, optionsOf(given, ['swap']).swap === true) };
    },
  },
  material: {
    says: 'adds a material of your own, in the form of `materials` in a saved project; or changes the one with this id',
    takes: '{ id, kind: "stick" | "sheet" | …, label: { en, ru }, … }',
    example: 'material({ id: "my-45x120", kind: "stick", label: { en: "Timber", ru: "Брус" }, width: 45, height: 120, stock: [6000] })',
    run: (p, [m]) => {
      const own = checked(() => readMaterial(m));
      return change(p, { customMaterials: [...p.model.customMaterials.filter((x) => x.id !== own.id), own] });
    },
  },
  settings: {
    says: 'how the order is worked out: saw cut, longest stick and `trim`, what is sawn off a crooked end of every stick, in mm, extra sheets in %',
    takes: '{ kerf?, trim?, sheetWaste?, maxStock?, fasteners?, currency? }',
    example: 'settings({ kerf: 3, maxStock: 6000 })',
    run: (p, [given]) => {
      const o = optionsOf(given, ['kerf', 'trim', 'sheetWaste', 'maxStock', 'fasteners', 'currency']);
      return change(p, { settings: checked(() => readSettings({ ...p.model.settings, ...o })) });
    },
  },
  joint: {
    says: 'how all joints of a kind are fastened: Ø and length in mm, `count` in each, `every` mm along; what is left out is worked out, null makes them as usual again',
    takes: `"${JOINT_KINDS.join('" | "')}", { by?: "screws" | "nails" | "bolts" | "straps", d?, length?, count?, every? } | null`,
    example: 'joint("rafter", { by: "screws", d: 8, count: 3 })',
    run: (p, [kind, given]) => {
      const k = oneOf(kind, JOINT_KINDS, 'the kind of joint');
      const { [k]: _, ...others } = p.model.joints ?? {};
      const o = given === null ? {} : optionsOf(given, ['by', 'd', 'length', 'count', 'every']);
      if (o.by !== undefined) oneOf(o.by, WAYS[k], `a ${k} joint is made with, and that`);
      const joints = checked(() => readJoints(Object.keys(o).length ? { ...others, [k]: o } : others));
      const { joints: __, ...model } = p.model;
      return { ...p, model: { ...model, ...(Object.keys(joints).length && { joints }) } };
    },
  },
  price: {
    says: 'sets prices by material; null takes one away',
    takes: '{ [material]: { value, per: "m3" | "m2" | "m" | "pcs" | "kg" | … } | null }',
    example: 'price({ "ru-50x200": { value: 18000, per: "m3" } })',
    run: (p, [given]) => {
      if (given === null || typeof given !== 'object' || Array.isArray(given))
        throw new ScriptError('prices go in { material: { value, per } }');
      const all = Object.entries({ ...p.model.settings.prices, ...(given as Readonly<Record<string, Json>>) }).filter(
        ([, v]) => v != null,
      ) as [string, Price][];
      return change(p, { settings: checked(() => readSettings({ ...p.model.settings, prices: Object.fromEntries(all) })) });
    },
  },
  site: {
    says: 'where it will stand: the building code, what its maps give for snow in kPa and for wind in kPa (ru, ca) or m/s (eu, us), soil, `water` in it before winter (dry: high ground, wet: a hollow; frost lifts piles the more), depth of frost in m, `place` of the frost tables, `cargo` in t, `safety` of the whole project: how many times stronger than the code asks, 1 to 3, 1 when nobody says; a roof, a house or piles can be asked for more, and `forAll` forgets that, so that all of them go by the one of the project',
    takes:
      '{ code?: "ru" | "eu" | "us" | "ca", snow?, wind?, rain?, terrain?, soil?: "gravel" | "sand" | "sandyLoam" | "firm" | "soft" | "bad", water?: "dry" | "usual" | "wet", frost?, place?, timber?, cargo?, safety?, forAll?: true }',
    example: 'site({ code: "eu", snow: 1.5, wind: 25, soil: "firm", frost: 0.8 })',
    run: (p, [given]) => {
      const o = optionsOf(given, [
        'code',
        'snow',
        'wind',
        'rain',
        'terrain',
        'soil',
        'water',
        'frost',
        'place',
        'timber',
        'cargo',
        'safety',
        'margin',
        'forAll',
      ]);
      const old: Partial<LoadSite> = p.model.site ?? {};
      if (o.soil != null) oneOf(o.soil, SOILS, 'soil');
      if (o.water != null) oneOf(o.water, GROUND_WATER, 'water');
      const code: CodeId = o.code === undefined ? (old.code ?? usualCode(p.model.preset)) : oneOf(o.code, CODE_IDS, 'code');
      // what the maps of one code say means nothing under another
      const { safety, forAll, ...said } = o;
      const asked = safetyIn(safety);
      const more = safety === undefined ? {} : { margin: asked ? Math.round((asked - SAFETY.least) * 1e4) / 1e4 : null };
      const { soil, water, frost, cargo, margin } = old;
      const { snow, wind } = CODES[code].site;
      for (const [name, { max, unit }] of [
        ['snow', snow],
        ['wind', wind],
      ] as const)
        if (typeof o[name] === 'number' && o[name] > max) throw new ScriptError(`${name} goes up to ${max} ${unit}: it is in SI units`);
      const start = old.code === code ? old : { code, ...emptySite(code), soil, water, frost, cargo, margin };
      return change(p, {
        site: checked(() => readSite({ ...start, ...said, ...more, code })),
        ...(forAll === true && { groups: p.model.groups.map(withoutOwnSafety) }),
      });
    },
  },
  rename: {
    says: 'names the project',
    takes: 'name',
    example: 'rename("Garage")',
    run: (p, [name]) => ({ ...p, name: textOf(name, 'the name') }),
  },
  load: {
    says: 'puts another project in place of this one, in the form `world()` gives',
    takes: 'world',
    example: 'load({ solsmith: 10, sizes: "ru", things: [] })',
    replaces: true,
    run: (_, [world]) => checked(() => modelOf(world)),
  },
} as const satisfies Verbs;

import { SOILS } from '@buildkit/physics';
import { ScriptError } from '@buildkit/script';
import { CODE_IDS, emptySite, type CodeId } from '@buildkit/norms';
import { JOINT_KINDS, WAYS } from '../joints';
import { readJoints, readMaterial, readPreset, readSettings, readSite } from '../file/file';
import type { LoadSite, Price } from '../model/model';
import { isBuiltIn, usualCode, type BuiltInId, type OwnPreset } from '../materials/presets';
import { withPreset } from '../model/swap';
import { modelOf } from '../file/world';
import { checked, oneOf, optionsOf, textOf } from './read';
import { change, type Verbs } from './state';

/** Verbs about the project as a whole: its code, materials and prices. */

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
    says: 'how the order is worked out: saw cut and longest stick in mm, extra sheets in %',
    takes: '{ kerf?, sheetWaste?, maxStock?, fasteners?, currency? }',
    example: 'settings({ kerf: 3, maxStock: 6000 })',
    run: (p, [given]) => {
      const o = optionsOf(given, ['kerf', 'sheetWaste', 'maxStock', 'fasteners', 'currency']);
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
      const all = Object.entries({ ...p.model.settings.prices, ...given }).filter(([, v]) => v != null) as [string, Price][];
      return change(p, { settings: checked(() => readSettings({ ...p.model.settings, prices: Object.fromEntries(all) })) });
    },
  },
  site: {
    says: 'where it will stand: the building code, snow and wind as its maps give them, soil, depth of frost in m, `place` of the frost tables, `margin` on top of the code (0.25 for a quarter)',
    takes:
      '{ code?: "ru" | "eu" | "us" | "ca", snow?, wind?, rain?, terrain?, soil?: "gravel" | "sand" | "sandyLoam" | "firm" | "soft" | "bad", frost?, place?, timber?, cargo?, margin? }',
    example: 'site({ code: "eu", snow: 1.5, wind: 25, soil: "firm", frost: 0.8 })',
    run: (p, [given]) => {
      const o = optionsOf(given, ['code', 'snow', 'wind', 'rain', 'terrain', 'soil', 'frost', 'place', 'timber', 'cargo', 'margin']);
      const old: Partial<LoadSite> = p.model.site ?? {};
      if (o.soil != null) oneOf(o.soil, SOILS, 'soil');
      const code: CodeId = o.code === undefined ? (old.code ?? usualCode(p.model.preset)) : oneOf(o.code, CODE_IDS, 'code');
      // what the maps of one code say means nothing under another
      const { soil, frost, cargo, margin } = old;
      const start = old.code === code ? old : { code, ...emptySite(code), soil, frost, cargo, margin };
      return change(p, { site: checked(() => readSite({ ...start, ...o, code })) });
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
    example: 'load({ solsmith: 5, sizes: "ru", things: [] })',
    replaces: true,
    run: (_, [world]) => checked(() => modelOf(world)),
  },
} as const satisfies Verbs;

import { ScriptError } from '@buildkit/script';
import { CODE_IDS, emptySite, SOILS, type CodeId } from '@buildkit/norms';
import { readLand, readMaterial, readPreset, readSettings, readSite } from '../file';
import type { FramingModel, LoadSite, Price } from '../model';
import { applySheet, settle, type NewBox, type PlanSheet } from '../plan';
import { isBuiltIn, type BuiltInId, type OwnPreset } from '../presets';
import { withPreset } from '../swap';
import { modelOf } from '../world';
import { checked, finder, oneOf, optionsOf, textOf } from './read';
import { change, type Verbs } from './state';

/** Verbs about the project as a whole: its land, code, materials and prices. */

/** The code that goes with the sizes of a preset. */
export function usualCode(preset: FramingModel['preset']): CodeId {
  const base = typeof preset === 'string' ? preset : preset.base;
  return base === 'ru' || base === 'us' || base === 'ca' ? base : 'eu';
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
    says: 'how the order is worked out: saw cut and longest stick in mm, extra sheets in %',
    takes: '{ kerf?, sheetWaste?, maxStock?, fasteners?, currency? }',
    example: 'settings({ kerf: 3, maxStock: 6000 })',
    run: (p, [given]) => {
      const o = optionsOf(given, ['kerf', 'sheetWaste', 'maxStock', 'fasteners', 'currency']);
      return change(p, { settings: checked(() => readSettings({ ...p.model.settings, ...o })) });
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
  land: {
    says: 'the surveyed ground: a grid of levels, or only what changes of it: `at` is the point of the land under 0, 0 of the project, `turn` degrees, `zero` the surveyed level that is z 0. null makes it level again',
    takes: '{ name, step, columns, rows, levels, at: { x, y }, turn, zero } | null',
    example: 'land({ turn: 15 })',
    run: (p, [given]) => {
      const { land: old, ...rest } = p.model;
      if (given === null) return { ...p, model: rest };
      const o = optionsOf(given, ['name', 'step', 'columns', 'rows', 'levels', 'at', 'turn', 'zero']);
      return { ...p, model: { ...rest, land: checked(() => readLand({ ...old, ...o })) } };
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
    run: (_, [world]) => checked(() => modelOf(world)),
  },
  fromDrawing: {
    says: 'brings piles and containers of a 2D drawing over; the editor does it by itself',
    takes: 'id, name, { piles, boxes }, { name, height }',
    example: 'fromDrawing("s1", "Plan", { piles: {}, boxes: {} }, { name: "Container", height: 2591 })',
    run: (p, [id, name, sheet, box]) => ({
      ...p,
      model: applySheet(p.model, textOf(id, 'id'), textOf(name, 'name'), sheet as unknown as PlanSheet, box as unknown as NewBox),
    }),
  },
  matchDrawing: {
    says: 'takes over where a 2D drawing has put things of this project; the editor does it by itself',
    takes: 'id, name, { piles, boxes }, { name, height }',
    example: 'matchDrawing("s1", "Plan", { piles: {}, boxes: {} }, { name: "Container", height: 2591 })',
    run: (p, [id, name, sheet, box]) => ({
      ...p,
      model: settle(
        p.model,
        textOf(id, 'id'),
        textOf(name, 'name'),
        sheet as unknown as PlanSheet,
        box as unknown as NewBox,
        finder(p.model),
      ),
    }),
  },
} as const satisfies Verbs;

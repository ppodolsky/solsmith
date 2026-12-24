import { FileError, presetFromText, readPresetFile, writePreset, type Preset } from '@buildkit/framing';
import { library } from '@/app/sketches';
import { download, fileBase } from '@/lib/file';
import { uid } from '@/lib/id';
import { translatePreset } from '@/i18n/presets';
import { parseTemplate } from '@/tools/drawing/model/parse';
import { BUILT_IN, type View } from './built-in';
import { drawingIn, kitOf, takeDrawing } from './drawing';
import { countsOf, type Counts } from './run';

/**
 * All presets there are: those of the app and the user's own, which live in the library next to
 * projects and travel with the account. The library knows them by the name they had when all they
 * could keep was a drawing.
 */
export const PRESET_TOOL = 'piles-template';

/** What a list says about a preset of the user's. */
export interface OwnEntry {
  readonly id: string;
  readonly name: string;
  readonly kind: Preset['makes']['kind'];
  /** Of what was kept; a script has none before it runs. */
  readonly counts?: Counts;
}

/** Those of the app, in the language of the app. */
export const builtIns = (view?: View): Preset[] => BUILT_IN.filter((b) => !view || b.views.includes(view)).map((b) => translatePreset(b));

/** Of the user's own, those that put something in where it can be seen. */
export const ownPresets = (view: View): OwnEntry[] =>
  library
    .list(PRESET_TOOL)
    .map(({ id, name, summary }) => ({ id, name, ...(summaryIn(summary) ?? summaryOf(loadPreset(id))) }))
    .filter(({ kind, counts }) => kind === 'script' || !counts || isSeen(counts, view));
const isSeen = ({ pieces, piles, containers, shapes }: Counts, view: View) => piles + containers + (view === '3d' ? pieces : shapes) > 0;

type Summary = Pick<OwnEntry, 'kind' | 'counts'>;
/** Entries of earlier versions have none. */
function summaryIn(stored: string | undefined): Summary | null {
  try {
    return stored === undefined ? null : (JSON.parse(stored) as Summary);
  } catch {
    return null;
  }
}
function summaryOf(preset: Preset | null): Summary {
  if (!preset) return { kind: 'objects' };
  if (preset.makes.kind === 'script') return { kind: 'script' };
  return { kind: 'objects', counts: countsOf(preset.makes.objects) };
}

/** A preset by its id; null when there is none or it cannot be read. */
export function loadPreset(id: string): Preset | null {
  const own = library.load(id);
  if (!own || own.tool !== PRESET_TOOL) return builtIns().find((p) => p.id === id) ?? null;
  try {
    return { ...sound(readEntry(own.data, id)), name: own.name };
  } catch (e) {
    if (e instanceof FileError) return null;
    throw e;
  }
}
/** For scripts: a preset by its name, in the language of the app or in English, or by its id. */
export function findPreset(name: string): Preset | null {
  const isIt = (p: { readonly id: string; readonly name: string }) => p.id === name || p.name.toLowerCase() === name.trim().toLowerCase();
  const own = library.list(PRESET_TOOL).find(isIt);
  const id = own?.id ?? (builtIns().find(isIt) ?? BUILT_IN.find(isIt))?.id;
  return id === undefined ? null : loadPreset(id);
}
export const presetList = () => [
  ...library.list(PRESET_TOOL).map(({ name }) => ({ name, own: true })),
  ...builtIns('3d').map(({ name }) => ({ name })),
];

/** An entry of this version, or a drawing that an earlier one kept. */
function readEntry(data: unknown, id: string): Preset {
  if (typeof data === 'object' && data !== null && 'solsmithPreset' in data) return readPresetFile(data, id);
  const drawn = parseTemplate(data);
  const kept = drawn && takeDrawing(drawn);
  if (!kept) throw new FileError('damaged');
  return { id, name: '', makes: { kind: 'objects', objects: kitOf(kept) } };
}
/** With something in it, and its drawing checked too, before anybody relies on it. */
function sound(p: Preset): Preset {
  if (p.makes.kind === 'objects' && !drawingIn(p.makes.objects) && !p.makes.objects.items.length) throw new FileError('damaged');
  return p;
}

/** Keeps a preset; under an id that is there, in place of that one. */
export function savePreset(preset: Omit<Preset, 'id'>, id = uid('t')): string {
  const summary = JSON.stringify(summaryOf({ ...preset, id }));
  library.save({ id, tool: PRESET_TOOL, name: preset.name, summary, data: writePreset(preset) });
  return id;
}
export function renamePreset(id: string, name: string): void {
  const preset = loadPreset(id);
  if (preset) savePreset({ ...preset, name }, id);
}
export const removePreset = (id: string): void => library.remove(id);

export const exportPreset = (preset: Preset): void =>
  download(
    new Blob([JSON.stringify(writePreset(preset), null, 1)], { type: 'application/json' }),
    `${fileBase(preset.name, 'preset')}.json`,
  );
/** Keeps the preset in a file; throws a `FileError`. */
export function importPreset(text: string): string {
  const preset = sound(presetFromText(text, ''));
  return savePreset(preset);
}

import { FileError, WORLD_VERSION } from '../file/file';
import { findMaterial } from '../materials/presets';
import { readObjects, writeObjects, type Kit, type Objects } from './objects';

/**
 * A preset is something with a name that can be put into a project: a group of objects as they were
 * kept, or a generator, a script that asks for sizes and makes them. Those that come with the app and
 * those of the user are the same thing.
 */
export interface Preset {
  readonly id: string;
  readonly name: string;
  /** In one line. */
  readonly about?: string;
  readonly makes: { readonly kind: 'objects'; readonly objects: Kit } | { readonly kind: 'script'; readonly source: string };
}

/** The form presets are stored and exchanged in. */
export interface PresetFile {
  readonly solsmithPreset: number;
  /** Version of the words and units it is written in, as in a project file, so that later versions can say it anew. */
  readonly solsmith: number;
  readonly name: string;
  readonly about?: string;
  /** One of the two. */
  readonly objects?: Objects;
  readonly script?: string;
}
export const PRESET_VERSION = 1;

/** No script a person writes is longer, characters. */
const LONGEST = 100_000;

export function writePreset({ name, about, makes }: Omit<Preset, 'id'>): PresetFile {
  return {
    solsmithPreset: PRESET_VERSION,
    solsmith: WORLD_VERSION,
    name,
    ...(about && { about }),
    ...(makes.kind === 'objects' ? { objects: writeObjects(makes.objects) } : { script: makes.source }),
  };
}

/** Checks a preset from outside; throws a `FileError`. A script is only read here: it runs in its interpreter and nowhere else. */
export function readPresetFile(raw: unknown, id: string): Preset {
  if (typeof raw !== 'object' || raw === null || !('solsmithPreset' in raw)) throw new FileError('otherKind');
  const {
    solsmithPreset: version,
    solsmith = WORLD_VERSION,
    name,
    about,
    objects,
    script,
  } = raw as Partial<Record<keyof PresetFile, unknown>>;
  if (typeof version !== 'number' || typeof solsmith !== 'number') throw new FileError('otherKind');
  if (version > PRESET_VERSION || solsmith > WORLD_VERSION) throw new FileError('newer');
  const isText = (v: unknown, most: number): v is string => typeof v === 'string' && v.trim() !== '' && v.length <= most;
  if (!isText(name, 200) || (about !== undefined && typeof about !== 'string')) throw new FileError('damaged');
  const head = { id, name, ...(about && { about: about.slice(0, 500) }) };
  if (script !== undefined) {
    if (!isText(script, LONGEST) || objects !== undefined) throw new FileError('damaged');
    return { ...head, makes: { kind: 'script', source: script } };
  }
  const kit = readObjects(objects);
  // every material comes along or is one everybody has
  const isKnown = (i: Kit['items'][number]) => !('material' in i) || !!findMaterial(i.material, kit.materials);
  if (!kit.items.every(isKnown)) throw new FileError('damaged');
  return { ...head, makes: { kind: 'objects', objects: kit } };
}

/** A preset out of the text of a file. */
export function presetFromText(text: string, id: string): Preset {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new FileError('notJson');
  }
  return readPresetFile(raw, id);
}

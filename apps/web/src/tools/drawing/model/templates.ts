import { library } from '@/app/sketches';
import { uid } from '@/lib/id';
import {
  CONTAINER_TEMPLATES,
  emptyDocument,
  pileGrid,
  containerTemplateName,
  instantiateContainers,
  mergeDocuments,
  type BackgroundDrawing,
  type ContainerType,
  type PileDesign,
  type PileGridSpec,
} from './deps';
import { parseTemplate } from './parse';
import { useProject } from '@/project/store';

/** Library tool id for the user's presets (kept apart from sketches). */
export const TEMPLATE_TOOL = 'piles-template';

/** What a preset brings into a design: background drawings and a drawing. */
export interface TemplateContent {
  readonly backgrounds: readonly BackgroundDrawing[];
  readonly doc: PileDesign;
}

/** A preset: containers, a grid of piles, a blank sheet — each made to the options — or one saved by the user. */
export type TemplateEntry =
  | { readonly kind: 'blank'; readonly id: string; readonly name: string }
  | { readonly kind: 'grid'; readonly id: string; readonly name: string }
  | { readonly kind: 'builtin'; readonly id: string; readonly name: string; readonly containers: readonly ContainerType[] }
  | { readonly kind: 'user'; readonly id: string; readonly name: string; readonly updatedAt: number };

export const builtInTemplates = (): TemplateEntry[] =>
  CONTAINER_TEMPLATES.map((t) => ({ kind: 'builtin', id: t.id, name: containerTemplateName(t.containers), containers: t.containers }));

/** Options of the built-in presets, as asked for when one is used. */
export interface PresetOptions {
  /** Containers: put piles under them, or draw the outline only. */
  readonly piles: boolean;
  readonly inset: number;
  /** `head` is the pile head of containers too. */
  readonly grid: PileGridSpec;
}

export const userTemplates = (): TemplateEntry[] =>
  library.list(TEMPLATE_TOOL).map((m) => ({ kind: 'user', id: m.id, name: m.name, updatedAt: m.updatedAt }));

/**
 * The content of a template, ready to insert. Every id is fresh: field work is tied to piles by id,
 * and a template's C1 is not the C1 whose readings were taken.
 */
export function instantiate(entry: TemplateEntry, o: PresetOptions): TemplateContent | null {
  switch (entry.kind) {
    case 'blank':
      return { backgrounds: [], doc: emptyDocument() };
    case 'grid':
      return { backgrounds: [], doc: withFreshIds(pileGrid(o.grid)) };
    case 'builtin': {
      const { background, design } = instantiateContainers(entry.containers, { head: o.grid.head, inset: o.inset }, uid('bg'));
      return { backgrounds: [background], doc: o.piles ? withFreshIds(design) : emptyDocument() };
    }
  }
  const content = parseTemplate(library.load(entry.id)?.data);
  return content && { backgrounds: content.backgrounds.map((b) => ({ ...b, id: uid('bg') })), doc: withFreshIds(content.doc) };
}

const withFreshIds = (doc: PileDesign): PileDesign => mergeDocuments(emptyDocument(), doc, { x: 0, y: 0 }, (prefix) => uid(prefix));

/** Saves the current design (without field work) as a preset. */
export function saveAsTemplate(name: string): void {
  const { backgrounds, doc } = useProject.getState().design;
  const data: TemplateContent = { backgrounds, doc };
  library.save({ id: uid('t'), tool: TEMPLATE_TOOL, name, data });
}

export const deleteTemplate = (id: string): void => library.remove(id);

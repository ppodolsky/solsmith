import { library } from '@/app/sketches';
import { uid } from '@/lib/id';
import {
  CONTAINER_TEMPLATES,
  containerTemplateName,
  instantiateContainers,
  mergeDocuments,
  type BackgroundDrawing,
  type ContainerType,
  type PileDesign,
} from './deps';
import { parseTemplate } from './parse';
import { useProject } from './store';

/** Library tool id for design templates (kept apart from sketches). */
export const TEMPLATE_TOOL = 'piles-template';

/** What a template brings into a design: background drawings and a pile field. */
export interface TemplateContent {
  readonly backgrounds: readonly BackgroundDrawing[];
  readonly doc: PileDesign;
}

/** A library entry: built-in (generated from containers, takes head / inset) or saved by the user. */
export type TemplateEntry =
  | { readonly kind: 'builtin'; readonly id: string; readonly name: string; readonly containers: readonly ContainerType[] }
  | { readonly kind: 'user'; readonly id: string; readonly name: string; readonly updatedAt: number };

export const builtInTemplates = (): TemplateEntry[] =>
  CONTAINER_TEMPLATES.map((t) => ({ kind: 'builtin', id: t.id, name: containerTemplateName(t.containers), containers: t.containers }));

export const userTemplates = (): TemplateEntry[] =>
  library.list(TEMPLATE_TOOL).map((m) => ({ kind: 'user', id: m.id, name: m.name, updatedAt: m.updatedAt }));

/**
 * The content of a template, ready to insert. Every id is fresh: field work is tied to piles by id,
 * and a template's C1 is not the C1 whose readings were taken.
 */
export function instantiate(entry: TemplateEntry, piles: { head: number; inset: number }): TemplateContent | null {
  if (entry.kind === 'builtin') {
    const { background, design } = instantiateContainers(entry.containers, piles, uid('bg'));
    return { backgrounds: [background], doc: withFreshIds(design) };
  }
  const content = parseTemplate(library.load(entry.id)?.data);
  return content && { backgrounds: content.backgrounds.map((b) => ({ ...b, id: uid('bg') })), doc: withFreshIds(content.doc) };
}

const withFreshIds = (doc: PileDesign): PileDesign =>
  mergeDocuments({ points: [], lines: [], constraints: [], elements: [] }, doc, { x: 0, y: 0 }, (prefix) => uid(prefix));

/** Saves the current design (drawings + pile field, no field work) as a template. */
export function saveAsTemplate(name: string): void {
  const { backgrounds, doc } = useProject.getState().design;
  const data: TemplateContent = { backgrounds, doc };
  library.save({ id: uid('t'), tool: TEMPLATE_TOOL, name, data });
}

export const deleteTemplate = (id: string): void => library.remove(id);

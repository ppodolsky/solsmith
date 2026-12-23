import {
  applySheet,
  planLinkOf,
  presetOf,
  settle,
  sheetChanges,
  CONTAINER_HEIGHTS,
  type FramingModel,
  type PlanSheet,
} from '@buildkit/framing';
import { library } from '@/app/sketches';
import i18n from '@/i18n';
import { sameJson } from '@/lib/same';
import { openSketch, saveCurrent as saveSheet, startNew as newSheet } from '../drawing/model/library';
import { parseProject } from '../drawing/model/parse';
import { nextLabel, useProject } from '../drawing/model/store';
import { listProjects, openProject, saveCurrent as saveModel, startNew as newModel } from '../modeling/model/library';
import { useEditor } from '../modeling/model/editor';
import { startPreset } from '../modeling/model/presets';
import { findIn, useFraming } from '../modeling/model/store';
import { planSheetOf, reference, withChanges, withReference } from './sheet';

/** One project seen two ways: these carry piles and containers between the 2D drawing and the 3D model. */

/** The pile a drawing that names none is about. */
export const usualPile = (): string => presetOf(startPreset()).defaults.pile;

const newBox = () => ({ name: i18n.t('common:view.container'), height: CONTAINER_HEIGHTS.standard });
const isEmpty = (s: PlanSheet) => !Object.keys(s.piles).length && !Object.keys(s.boxes).length;
const linked = (model: unknown, sheet: string): boolean => {
  const groups = (model as Partial<FramingModel> | undefined)?.groups;
  return Array.isArray(groups) && groups.some((g) => g?.plan?.sheet === sheet);
};

/** Brings the open 3D project up to date with a drawing, if anything in the drawing changed. */
function pull(id: string, name: string, now: PlanSheet): void {
  const { model, change } = useFraming.getState();
  const last = planLinkOf(model);
  if (last?.sheet === id && sameJson(last.last, now)) return;
  change((m) => applySheet(m, id, name, now, newBox()));
}

/** From the drawing on screen to the 3D editor: its own project, or the open one if that is empty. */
export function to3d(): void {
  const { sketch, design } = useProject.getState();
  const { sheet, skipped } = planSheetOf(design, usualPile());
  const { model } = useFraming.getState();
  if (!linked(model, sketch.id)) {
    const saved = listProjects().find((p) => linked(library.load(p.id)?.data, sketch.id));
    const open = !!saved && openProject(saved.id);
    if (!open) {
      if (isEmpty(sheet)) return; // nothing to carry over: just go there
      if (model.items.length) newModel();
      if (!useFraming.getState().name) useFraming.getState().rename(sketch.name);
    }
  }
  pull(sketch.id, sketch.name, sheet);
  if (skipped) useEditor.getState().patch({ message: i18n.t('common:view.skipped', { count: skipped }) });
}

/** Called when the 3D editor opens by itself: the drawing may have been changed since. */
export function refresh3d(): void {
  const link = planLinkOf(useFraming.getState().model);
  if (!link) return;
  const open = useProject.getState();
  const stored = open.sketch.id === link.sheet ? null : library.load(link.sheet);
  const design = stored ? parseProject(stored.data)?.design : open.sketch.id === link.sheet ? open.design : undefined;
  if (design) pull(link.sheet, stored?.name ?? open.sketch.name, planSheetOf(design, usualPile()).sheet);
}

/** From the 3D editor to its drawing, with what was changed in 3D; a new drawing if it has none. */
export function to2d(): void {
  const { model, name } = useFraming.getState();
  if (!model.items.length) return;
  const link = planLinkOf(model);
  const found = !!link && (useProject.getState().sketch.id === link.sheet || openSketch(link.sheet));
  if (!found) {
    newSheet();
    useProject.getState().rename(name || i18n.t('project:sketch.untitled'));
  }
  push();
  saveSheet();
  saveModel();
}

/** Called when the drawing opens by itself: the open 3D project may be about it. */
export function refresh2d(): void {
  if (linked(useFraming.getState().model, useProject.getState().sketch.id)) push();
}

function push(): void {
  const { model } = useFraming.getState();
  const { sketch, design, setDesign } = useProject.getState();
  const find = findIn(model);
  const usual = usualPile();
  const changes = sheetChanges(model, sketch.id, find);
  const next = changes ? withChanges(design, changes, usual, (doc) => nextLabel(doc.elements)) : design;
  const backgrounds = withReference(next.backgrounds, reference(model, find, i18n.t('common:view.model')));
  if (changes || !sameJson(backgrounds, design.backgrounds)) setDesign({ ...next, backgrounds });
  if (!changes && linked(model, sketch.id)) return;
  const now = planSheetOf(useProject.getState().design, usual).sheet;
  useFraming.getState().change((m) => settle(m, sketch.id, sketch.name, now, newBox(), find));
}

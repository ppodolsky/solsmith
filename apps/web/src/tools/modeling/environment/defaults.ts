import type { FramingModel } from '@buildkit/framing';
import { doing, useProject } from '@/project/store';
import { isKnown, setSite, siteOf } from '../loads/site';
import { drawWith, useEditor } from '../model/editor';
import { idOf, startModel, usePresets } from '../model/presets';
import { sameJson } from '@/lib/same';

type Around = Pick<FramingModel, 'preset' | 'site'>;

const sameSizes = (a: Around, b: Around) => sameJson(a.preset, b.preset);
const samePlace = (a: Around, b: Around) => sameJson(siteOf(a), siteOf(b));

/** What one of the two has to give that the other does not have yet. */
export const differsIn = (from: Around, to: Around) => ({
  sizes: !sameSizes(from, to),
  place: !!from.site && !samePlace(from, to),
});

/**
 * After what new projects start with was changed: the open project goes along in what it had from there
 * and nothing hangs on yet, its sizes while it is empty and its place while that is not known.
 */
export function goAlong(before: Around): void {
  const now = startModel();
  const { model } = useProject.getState();
  const isEmpty = !model.items.length;
  const differs = differsIn(now, model);
  if (differs.place && samePlace(model, before) && (isEmpty || !isKnown(siteOf(model)))) setSite(now.site!);
  if (differs.sizes && sameSizes(model, before) && isEmpty) {
    doing.now('sizes', now.preset);
    useEditor.getState().patch(drawWith(now.preset));
  }
}

/** New projects will start with what this one has. */
export function makeDefault({ preset, site }: Around): void {
  const { save, setStandard, setSite: setPlace } = usePresets.getState();
  if (typeof preset !== 'string') save(preset);
  setStandard(idOf(preset));
  if (site) setPlace(site);
}

import { createContext, useContext } from 'react';
import type { FramingModel, LoadSite } from '@buildkit/framing';
import { useProject } from '@/project/store';

/** What something is built in: whose sizes there are to buy, and where it stands. */
export interface Surroundings extends Pick<FramingModel, 'preset' | 'site' | 'customMaterials'> {
  /** Typed in place of the preset's; empty when it is not. */
  readonly currency: string;
}

/** Surroundings to look at and change in place of the open project's: those new projects start with. */
export const OtherSurroundings = createContext<(Surroundings & { setSite: (site: LoadSite) => void }) | null>(null);

/** Those of the open project, unless others are looked at. */
export function useSurroundings(): Surroundings {
  const other = useContext(OtherSurroundings);
  const preset = useProject((s) => s.model.preset);
  const site = useProject((s) => s.model.site);
  const customMaterials = useProject((s) => s.model.customMaterials);
  const currency = useProject((s) => s.model.settings.currency);
  return other ?? { preset, site, customMaterials, currency };
}

import { cutoutsFor, jointsUnder, type Cutouts, type Fixed } from '@buildkit/framing';
import { findIn, useProject } from '@/project/store';
import { judgedOf } from '../loads/site';
import { perModel } from '../model/derived';

/** What fastens the sticks to each other, joint by joint; roofs are judged first, so that joints hold what pulls at them. */
export const fixedOf = perModel((m): readonly Fixed[] => jointsUnder(m, findIn(m), judgedOf(m)));
export const useFixed = (): readonly Fixed[] => fixedOf(useProject((s) => s.model));

/** What joints ask to be sawn out of the sticks: the same in the 3D view, in files, on the cutting map and in the guide. */
export const sawnOutOf = perModel((m): Cutouts => cutoutsFor(fixedOf(m)));

import type { CodeId } from '../types';
import { ca } from './ca';
import { eu } from './eu';
import { ru } from './ru';
import type { TimberCode } from './types';
import { us } from './us';

export * from './types';
export { airIn, saying, type Air, type Stands } from './damp';

/**
 * What sawn softwood bears under each code, by how damp they are where they stand. Snow sets how
 * long the load lasts, also where wind comes on top of it: codes would allow a little more then.
 */
export const TIMBER: Readonly<Record<CodeId, TimberCode>> = { ru, eu, us, ca };

/** The grade itself if the code knows it, else the code's usual one. */
export const gradeOf = (code: CodeId, grade: string | null | undefined): string =>
  TIMBER[code].grades.find((g) => g.id === grade)?.id ?? TIMBER[code].grades[0]!.id;

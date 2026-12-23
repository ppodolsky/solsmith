import { entry } from './library/entry';

/** How steep the banks of a levelled place may be without a report on the soil: IBC 2024, appendix J. */
export const BANK = {
  ...entry('J106.1', 'metres out for a metre up or down, for soil that is cut', { out: 2 }),
  url: 'https://up.codes/viewer/utah/ibc-2024/chapter/J/grading',
};

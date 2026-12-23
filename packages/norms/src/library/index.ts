/**
 * What the documents say, as numbers and nothing else: one dictionary per document, every entry with
 * its clause and a line on what it is. Formulas live next door, in `codes`, `timber`, `steel`,
 * `joints` and `soil`, and take every number of a document from here.
 */
import { AISC360 } from './aisc360';
import { ASCE7 } from './asce7-22';
import type { DocId } from './docs';
import { EN1990 } from './en1990';
import { EN1991_1_1 } from './en1991-1-1';
import { EN1991_1_3 } from './en1991-1-3';
import { EN1991_1_4 } from './en1991-1-4';
import { EN1993 } from './en1993';
import { EN1995 } from './en1995';
import { EN1997 } from './en1997';
import { EN338 } from './en338';
import type { Entry } from './entry';
import { IBC2024 } from './ibc2024';
import { ISO1496 } from './iso1496';
import { NBC2020 } from './nbc2020';
import { NDS2018 } from './nds2018';
import { O86 } from './o86';
import { S16 } from './s16';
import { SDPWS } from './sdpws';
import { SP16 } from './sp16';
import { SP20 } from './sp20';
import { SP22 } from './sp22';
import { SP24 } from './sp24';
import { SP64 } from './sp64';

export type { Entry } from './entry';
export { DOCS, type DocId, type DocUse, type NormDoc } from './docs';
export { FEEL } from './soil-feel';
export { RU_TOWNS } from './ru-towns';
export { CA_FROST, CA_RULES } from './frost/ca';
export { FROST_CURVE } from './frost/curve';
export { EU_FROST, LV_SAND, NO_FROST } from './frost/eu';
export { RU_FROST, RU_NEAR, RU_PERMAFROST } from './frost/ru';
export { FROST_SOURCES, type FrostSource } from './frost/sources';
export { US_FROST } from './frost/us';
export {
  AISC360,
  ASCE7,
  EN1990,
  EN1991_1_1,
  EN1991_1_3,
  EN1991_1_4,
  EN1993,
  EN1995,
  EN1997,
  EN338,
  IBC2024,
  ISO1496,
  NBC2020,
  NDS2018,
  O86,
  S16,
  SDPWS,
  SP16,
  SP20,
  SP22,
  SP24,
  SP64,
};

/** Every dictionary by its document. */
export const LIBRARY: Readonly<Partial<Record<DocId, Readonly<Record<string, Entry<unknown>>>>>> = {
  sp20: SP20,
  sp64: SP64,
  sp22: SP22,
  sp24: SP24,
  sp16: SP16,
  en1990: EN1990,
  'en1991-1-1': EN1991_1_1,
  'en1991-1-3': EN1991_1_3,
  'en1991-1-4': EN1991_1_4,
  en1993: EN1993,
  en1995: EN1995,
  en1997: EN1997,
  en338: EN338,
  ibc2024: IBC2024,
  'asce7-22': ASCE7,
  nds2018: NDS2018,
  aisc360: AISC360,
  sdpws: SDPWS,
  nbc2020: NBC2020,
  o86: O86,
  s16: S16,
  iso1496: ISO1496,
};

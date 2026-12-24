/**
 * What the documents say, as numbers and nothing else: one dictionary per document, every entry with
 * its clause and a line on what it is. Formulas live next door, in `codes`, `timber`, `steel`,
 * `joints` and `soil`, and take every number of a document from here.
 */
import { AISC360 } from './aisc360';
import { ASCE7 } from './asce7-22';
import { BSA, BSI, H_TIES, LBS, LUS, POST_CAPS, WBR } from './connectors';
import { DCA6 } from './dca6';
import { DECKING, IRC_DECK, NBC_DECK } from './decks';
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
import { IRC, IRC_NOTCH } from './irc';
import { ISO1496 } from './iso1496';
import { METAL_TILE } from './metal-tile';
import { NBC2020 } from './nbc2020';
import { NBC9 } from './nbc9';
import { NDS2018 } from './nds2018';
import { O86 } from './o86';
import { S16 } from './s16';
import { SDPWS } from './sdpws';
import { SP15 } from './sp15';
import { SP16 } from './sp16';
import { SP20 } from './sp20';
import { SP22 } from './sp22';
import { SP24 } from './sp24';
import { SP31 } from './sp31';
import { SP516 } from './sp516';
import { SP64 } from './sp64';
import { SP71 } from './sp71';
import { BFS, DIN1946, EN16798, EN17037, FI1009, FI1010, GEG, ISO13788, ISO6946, LBN002, RECUPERATOR, WT } from './warm/eu';
import { BOILERS, CEUD, EMBER, NEED, RECS } from './warm/energy';
import { STO012 } from './warm/frost';
import { IECC, IRC_AIR, NBC936 } from './warm/na';
import { AWPA, EN335, IRC_WOOD, NBC_WOOD, SP2, SP28, WPA } from './wood';
import { GOST30494, SANPIN, SP50, SP50_2012, SP55, SP60 } from './warm/ru';
import { CRAWL_DE, EN13779, FACADE_DE, IRC_VENTS, NBC_VENTS, ROOF_DE, SP17, SP522, SP54, SP7 } from './warm/vents';

export type { HangerEntry } from './connectors';
export type { Entry } from './entry';
export { DOCS, type DocId, type DocUse, type NormDoc } from './docs';
export { PRACTICE } from './practice';
export { RU_TOWNS } from './ru-towns';
export { CA_FROST, CA_RULES } from './frost/ca';
export { EU_FROST, LV_SAND, NO_FROST } from './frost/eu';
export { RU_FROST, RU_NEAR, RU_PERMAFROST } from './frost/ru';
export { FROST_SOURCES, type FrostSource } from './frost/sources';
export { US_FROST } from './frost/us';
export {
  AISC360,
  ASCE7,
  DCA6,
  DECKING,
  IRC_DECK,
  NBC_DECK,
  EN1990,
  EN1991_1_1,
  EN1991_1_3,
  EN1991_1_4,
  EN1993,
  EN1995,
  EN1997,
  EN338,
  IBC2024,
  IRC,
  ISO1496,
  METAL_TILE,
  NBC2020,
  NBC9,
  NDS2018,
  O86,
  S16,
  SDPWS,
  SP15,
  SP16,
  SP20,
  SP22,
  SP24,
  SP31,
  SP516,
  SP64,
  SP71,
  BFS,
  DIN1946,
  EN16798,
  EN17037,
  FI1009,
  FI1010,
  GEG,
  ISO13788,
  ISO6946,
  LBN002,
  RECUPERATOR,
  WT,
  IECC,
  IRC_AIR,
  NBC936,
  GOST30494,
  SANPIN,
  SP50,
  SP50_2012,
  SP55,
  SP60,
  STO012,
  BOILERS,
  CEUD,
  EMBER,
  NEED,
  RECS,
  AWPA,
  EN335,
  IRC_WOOD,
  NBC_WOOD,
  SP2,
  SP28,
  WPA,
  IRC_NOTCH,
  BSA,
  BSI,
  WBR,
  LBS,
  LUS,
  H_TIES,
  POST_CAPS,
  CRAWL_DE,
  EN13779,
  FACADE_DE,
  IRC_VENTS,
  NBC_VENTS,
  ROOF_DE,
  SP17,
  SP522,
  SP54,
  SP7,
};
export type { MostHeat } from './warm/eu';

/** Every dictionary by its document. */
export const LIBRARY: Readonly<Partial<Record<DocId, Readonly<Record<string, Entry<unknown>>>>>> = {
  sp20: SP20,
  sp64: SP64,
  sp15: SP15,
  sp516: SP516,
  sp71: SP71,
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
  sp31: SP31,
  nbc9: NBC9,
  irc: IRC,
  dca6: DCA6,
  ircDeck: IRC_DECK,
  nbcDeck: NBC_DECK,
  decking: DECKING,
  metalTile: METAL_TILE,
  sp50: SP50,
  sp50old: SP50_2012,
  gost30494: GOST30494,
  sp55: SP55,
  sp60: SP60,
  sanpin: SANPIN,
  sto012: STO012,
  iecc: IECC,
  ircAir: IRC_AIR,
  nbc936: NBC936,
  geg: GEG,
  fi1010: FI1010,
  bfs: BFS,
  wt: WT,
  lbn002: LBN002,
  en16798: EN16798,
  din1946: DIN1946,
  fi1009: FI1009,
  en17037: EN17037,
  iso6946: ISO6946,
  iso13788: ISO13788,
  recuperator: RECUPERATOR,
  recs: RECS,
  ceud: CEUD,
  need: NEED,
  ember: EMBER,
  boilers: BOILERS,
  en335: EN335,
  wpa: WPA,
  awpa: AWPA,
  ircWood: IRC_WOOD,
  nbcWood: NBC_WOOD,
  sp28: SP28,
  sp2: SP2,
  ircNotch: IRC_NOTCH,
  bsa: BSA,
  bsi: BSI,
  wbr: WBR,
  lbs: LBS,
  lus: LUS,
  hTies: H_TIES,
  postCaps: POST_CAPS,
  sp54: SP54,
  sp7: SP7,
  en13779: EN13779,
  sp17: SP17,
  sp522: SP522,
  ircVents: IRC_VENTS,
  nbcVents: NBC_VENTS,
  crawlDe: CRAWL_DE,
  roofDe: ROOF_DE,
  facadeDe: FACADE_DE,
};

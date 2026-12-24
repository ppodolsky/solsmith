import type { LandKind } from '@buildkit/physics';
import { CRAWL_DE, EN13779, FACADE_DE, IRC_VENTS, NBC_VENTS, ROOF_DE, SP17, SP522, SP54, SP7, type DocId, type Entry } from './library';
import type { Weather } from './climate';
import type { CodeId, Ref } from './types';

/** What codes want of the openings of closed spaces, so that they stay dry. m² of free openings; mm. */
export interface VentWant {
  /** All of them together. */
  readonly free: number;
  /** One of them at least. */
  readonly each: number;
  /** Counted by what is free of slats and nets, or by the size of the hole. */
  readonly isNet: boolean;
  /** Shares that have to be at the bottom and at the top of a sloping space; none where it is not said. */
  readonly ends: number | null;
  readonly refs: readonly Ref[];
}
export interface GapWant {
  /** Air over the insulation or behind the cladding, mm. */
  readonly gap: number;
  /** m² for every metre at the bottom, and at the top; null where the code has no number. */
  readonly low: number | null;
  readonly top: number | null;
  readonly refs: readonly Ref[];
  /** Known from makers who go by the code, not read in it: less is no fault, only less than they advise. */
  readonly isAdvised?: boolean;
}
const at = (doc: DocId, e: Entry<unknown>): Ref => ({ doc, clause: e.clause });
const CM2 = 1e-4;

/** Of a space under a floor of so many m² that is closed all round. */
export function crawlWant(code: CodeId, area: number): VentWant {
  if (code === 'ru') {
    const { share, each } = SP54.under.value;
    return { free: share * area, each, isNet: false, ends: null, refs: [at('sp54', SP54.under)] };
  }
  if (code === 'us')
    return { free: IRC_VENTS.under.value.share * area, each: 0, isNet: true, ends: null, refs: [at('ircVents', IRC_VENTS.under)] };
  if (code === 'ca')
    return { free: NBC_VENTS.under.value * area, each: 0, isNet: true, ends: null, refs: [at('nbcVents', NBC_VENTS.under)] };
  return { free: CRAWL_DE.under.value.usual * CM2 * area, each: 0, isNet: false, ends: null, refs: [at('crawlDe', CRAWL_DE.under)] };
}

/** Of a cold attic of so many m² in plan under a roof of so many degrees. */
export function atticWant(code: CodeId, w: Weather | null, area: number, pitch: number): VentWant {
  if (code === 'ru') return { free: SP17.attic.value * area, each: 0, isNet: false, ends: null, refs: [at('sp17', SP17.attic)] };
  if (code === 'us') {
    const { share, balanced, cold, high } = IRC_VENTS.attic.value;
    // the smaller share takes a retarder in cold zones, and nobody has said there is one
    const isCold = cold.includes((w?.zone?.[0] ?? '6') as '6');
    return { free: (isCold ? share : balanced) * area, each: 0, isNet: true, ends: high, refs: [at('ircVents', IRC_VENTS.attic)] };
  }
  if (code === 'ca') {
    const { share, flat, slope, end } = NBC_VENTS.attic.value;
    const isFlat = Math.tan((pitch * Math.PI) / 180) < slope;
    return { free: (isFlat ? flat : share) * area, each: 0, isNet: true, ends: end, refs: [at('nbcVents', NBC_VENTS.attic)] };
  }
  const { low, top } = ROOF_DE.gap.value;
  const slopes = area / Math.cos((pitch * Math.PI) / 180);
  return { free: (low + top) * slopes, each: 0, isNet: false, ends: null, refs: [at('roofDe', ROOF_DE.gap)] };
}

/** Of the air between the insulation and the covering of a slope `run` m long in plan, for every metre of eaves and of ridge. */
export function roofGapWant(code: CodeId, w: Weather | null, run: number, pitch: number): GapWant {
  if (code === 'ru') {
    const { high, eaves, ridge } = SP17.gap.value;
    return { gap: high, low: eaves * CM2, top: ridge * CM2, refs: [at('sp17', SP17.gap)] };
  }
  if (code === 'us') {
    const { free } = atticWant(code, w, run, pitch);
    return {
      gap: IRC_VENTS.gap.value,
      low: free / 2,
      top: free / 2,
      refs: [at('ircVents', IRC_VENTS.gap), at('ircVents', IRC_VENTS.attic)],
    };
  }
  if (code === 'ca') {
    const free = NBC_VENTS.attic.value.flat * run;
    return {
      gap: NBC_VENTS.gap.value,
      low: free / 2,
      top: free / 2,
      refs: [at('nbcVents', NBC_VENTS.gap), at('nbcVents', NBC_VENTS.attic)],
    };
  }
  const { high, eaves, ridge, low, top } = ROOF_DE.gap.value;
  const slope = run / Math.cos((pitch * Math.PI) / 180);
  return {
    gap: high,
    low: Math.max(eaves * CM2, low * slope),
    top: Math.max(ridge * CM2, top * 2 * slope),
    refs: [at('roofDe', ROOF_DE.gap)],
  };
}

/** Of the air behind cladding; null where no number was found. */
export function facadeWant(code: CodeId): GapWant | null {
  if (code === 'ru') return { gap: SP522.gap.value.least, low: null, top: null, refs: [at('sp522', SP522.gap)], isAdvised: true };
  if (code !== 'eu') return null;
  const { deep, ends } = FACADE_DE.gap.value;
  return { gap: deep, low: ends * CM2, top: ends * CM2, refs: [at('facadeDe', FACADE_DE.gap)] };
}

/** mm between where air is taken in and where it is blown out, at least. */
export function hoodsApart(code: CodeId): { readonly least: number; readonly ref: Ref } {
  if (code === 'us') return { least: IRC_VENTS.apart.value.side, ref: at('ircVents', IRC_VENTS.apart) };
  if (code === 'ca') return { least: NBC_VENTS.apart.value.side, ref: at('nbcVents', NBC_VENTS.apart) };
  return { least: EN13779.apart.value, ref: at('en13779', EN13779.apart) };
}
/** How high a duct that air rises in by itself ends over the level of the ridge, mm; `away`: from it, mm in plan. */
export function overRidge(away: number): number {
  const { over, near, level, down } = SP7.over.value;
  if (away <= near) return over;
  return away <= level ? 0 : -away * Math.tan((down * Math.PI) / 180);
}
export type HoleState = 'ok' | 'tooBig' | 'never';
/** Whether a round hole may go through a stick: `deep` mm across it the way it is loaded. */
export function holeIn(what: 'joist' | 'stud' | 'other', hole: number, deep: number): HoleState {
  if (what === 'other') return 'never';
  const { joist, stud } = IRC_VENTS;
  const { most, edge } = what === 'joist' ? joist.value : { most: stud.value.bearing, edge: stud.value.edge };
  return hole <= most * deep && (deep - hole) / 2 >= edge ? 'ok' : 'tooBig';
}

const LAND: Readonly<Record<CodeId, Readonly<Record<string, LandKind>>>> = {
  ru: { A: 'open', B: 'rough', C: 'town' },
  eu: { 0: 'open', I: 'open', II: 'open', III: 'rough', IV: 'town' },
  us: { D: 'open', C: 'open', B: 'rough' },
  ca: { open: 'open', rough: 'rough' },
};
/** What the land around does to everyday wind, by the kind of it that the loads were taken for; trees and houses when nobody has said. */
export const landOf = (code: CodeId, terrain: string | undefined): LandKind => LAND[code][terrain ?? ''] ?? 'rough';

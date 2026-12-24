import { PSF } from '@buildkit/geometry/units';
import { type GroundWater, type KnownSoil, type SoilId, SOIL, underBlade } from '@buildkit/physics';
import { EN1997, IBC2024, NBC2020, PRACTICE, SP22, SP24 } from '../library';
import { interpolate, n, rowAt } from '../math';
import type { Allowed, CodeId, Ref } from '../types';

/** A pile with one blade. Metres. */
export interface ScrewPile {
  readonly blade: number;
  readonly shaft: number;
  /** From the surface down to the blade. */
  readonly depth: number;
  /** How many piles share the load: codes trust few piles less when they are pulled. */
  readonly count: number;
  /** Whether wind can pull it. */
  readonly pulled: boolean;
  /** How deep the soil freezes; the soil above does not hold a pile that frost pulls. */
  readonly frozen?: number;
  /** How wet the soil gets before winter; as usual when left out. */
  readonly water?: GroundWater;
}
/** kN. */
interface Bearing {
  readonly down: Allowed;
  readonly up: Allowed;
  /** Against frost pulling it out of the soil that has not frozen. */
  readonly grip: Allowed;
}

const UNDER_WATER = SOIL.underWater.value;
const isSandy = (soil: KnownSoil) => soil === 'gravel' || soil === 'sand';
/** What the soil over a blade weighs in the winter: water carries it only where the ground is wet. */
const weighs = (water: GroundWater = 'usual') => (water === 'wet' ? UNDER_WATER : SOIL.moist.value);

/** What part of the layer over the blade that holds it, as thick as the blade is wide (SP 24, 7.2.10), is not frozen. */
const thawedOver = (p: ScrewPile) => Math.min(1, Math.max(0, (p.depth - (p.frozen ?? 0)) / p.blade));

/** How deep a blade has to be, in the unit of its diameter. */
export const leastDepth = (soil: KnownSoil, wide: number): number => SP24.leastDepth.value[isSandy(soil) ? 'sandy' : 'other'] * wide;

/** From one pile to the next at least, in widths of the wider blade: closer ones press on the same soil, and hold less than each alone. */
export const pilesApart = (code: CodeId): { readonly value: number; readonly ref: Ref } => ({
  value: SP24.apart.value,
  ref: code === 'ru' ? { doc: 'sp24', clause: SP24.apart.clause } : { doc: 'ibc2024', clause: '1810.2.5' },
});

// ---- Russia

function russian(soil: KnownSoil, p: ScrewPile): Bearing {
  const water = p.water ?? 'usual';
  const s = SP22.strength.value[soil][water];
  const less = SP22.strengthFactor.value;
  const c = s.c / less.c;
  const [a1, a2] = rowAt(SP24.bearing.value, s.phi / (isSandy(soil) ? less.sand : less.other)) as [number, number];
  // when the snow melts there may be water up to the surface
  const pressure = a1 * c + a2 * UNDER_WATER * p.depth;
  const long = Math.max(0, p.depth - p.blade);
  const column = SP24.shaftColumn.value[soil][water];
  // the middle of each of ten layers
  const rubFrom = (top: number) => {
    const part = Math.max(0, long - top);
    const f =
      Array.from({ length: 10 }, (_, i) => rowAt(SP24.shaft.value, top + (part * (i + 0.5)) / 10)[column]!).reduce((a, b) => a + b) / 10;
    return Math.PI * p.shaft * f * part;
  };
  const all = (Math.PI * p.blade ** 2) / 4;
  const work = SP24.work.value[soil];
  const bears = (share: number, area: number, trust: number, rub = rubFrom(0)): Allowed => ({
    value: (share * (pressure * area + rub)) / trust,
    how: `${share} × ((${n(a1)} × ${n(c)} + ${n(a2)} × ${UNDER_WATER} × ${n(p.depth)}) × ${n(area, 4)} + ${n(rub)}) / ${trust}`,
    ref: { doc: 'sp24', clause: '7.2.10, T 7.9, T 7.10' },
  });
  const ring = all - (Math.PI * p.shaft ** 2) / 4;
  // in the winter: the same soil as the one that lifts, with its strength against movements
  const slow = SP22.heaveStrength.value;
  const [b1, b2] = rowAt(SP24.bearing.value, s.phi / slow) as [number, number];
  const over = (b1 * s.c) / slow + b2 * weighs(water) * p.depth;
  // annex Ж counts on the whole grip of the shaft below the frost; what the blade adds is that of a pulled pile
  const held = (tip: number, rub: number): Allowed => ({
    value: (tip + rub) / SP22.heaveHolds.value,
    how: `(${n(tip)} + ${n(rub)}) / ${SP22.heaveHolds.value}`,
    ref: { doc: 'sp24', clause: 'Ж.2, Ж.4, 7.2.10, T 7.9' },
  });
  const pulledFactor = SP24.pulledFactor.value.find(([more]) => p.count > more)![1];
  return {
    down: bears(p.pulled ? work.both : work.pressed, all, SP24.pressedFactor.value),
    up: bears(work.both, ring, pulledFactor),
    grip: held(SP24.workPulled.value[soil][water] * over * ring * thawedOver(p), rubFrom(p.frozen ?? 0)),
  };
}

// ---- the rest: the soil under (or over) the blade alone; against frost clay holds on to the shaft too

type Other = Exclude<CodeId, 'ru'>;
/** Part of the full strength that may be used, pressed and pulled. */
const SHARE: Readonly<Record<Other, { down: number; up: number; ref: Ref }>> = {
  us: { down: IBC2024.pileShare.value, up: IBC2024.pileShare.value, ref: { doc: 'ibc2024', clause: IBC2024.pileShare.clause } },
  ca: { ...NBC2020.pileShare.value, ref: { doc: 'nbc2020', clause: NBC2020.pileShare.clause } },
  eu: { ...EN1997.share.value, ref: { doc: 'en1997', clause: EN1997.share.clause } },
};

function blade(code: Other, soil: KnownSoil, p: ScrewPile): Bearing {
  const { kPa, factors } = underBlade(soil, p.depth);
  const what = factors.map((f) => n(f)).join(' × ');
  const { ref, down, up } = SHARE[code];
  const all = (Math.PI * p.blade ** 2) / 4;
  const ring = all - (Math.PI * p.shaft ** 2) / 4;
  const bears = (part: number, area: number): Allowed => ({ value: part * kPa * area, how: `${part} × ${what} × ${n(area, 4)}`, ref });
  const strength = SOIL.strength.value[soil];
  const thawed = Math.max(0, p.depth - p.blade - (p.frozen ?? 0));
  const rub = 'cu' in strength ? SOIL.adhesion.value * strength.cu * Math.PI * p.shaft * thawed : 0;
  const half = PRACTICE.frostGrip.value;
  const over = underBlade(soil, p.depth, weighs(p.water));
  const part = ring * thawedOver(p);
  const grip: Allowed = {
    value: half * (over.kPa * part + rub),
    how: `${half} × (${over.factors.map((f) => n(f)).join(' × ')} × ${n(part, 4)} + ${n(rub)})`,
    ref,
  };
  return { down: bears(down, all), up: bears(up, ring), grip };
}

/** What a screw pile bears in a soil, design values; null where only a load test can tell. */
export function screwPile(code: CodeId, soil: SoilId, p: ScrewPile): Bearing | null {
  const most = SP24.largest.value;
  if (soil === 'bad' || p.blade > most.blade || p.depth > most.depth || p.depth <= 0) return null;
  return code === 'ru' ? russian(soil, p) : blade(code, soil, p);
}

const FOOTING: Readonly<Partial<Record<CodeId, { ref: Ref; kPa: Readonly<Partial<Record<KnownSoil, number>>>; unit: number }>>> = {
  us: { ref: { doc: 'ibc2024', clause: IBC2024.footing.clause }, kPa: IBC2024.footing.value, unit: PSF },
  ca: { ref: { doc: 'nbc2020', clause: NBC2020.footing.clause }, kPa: NBC2020.footing.value, unit: 1 },
};

/** What the soil bears under a small footing, kPa; null for peat and fill. Where a code has no value, the Russian one is used. */
export function underFooting(code: CodeId, soil: SoilId): { kPa: number; ref: Ref } | null {
  if (soil === 'bad') return null;
  const own = FOOTING[code];
  const value = own?.kPa[soil];
  if (own && value) return { kPa: value * own.unit, ref: own.ref };
  const narrow = SP22.narrowFooting.value[isSandy(soil) ? 'sandy' : 'other'];
  return { kPa: SP22.footing.value[soil] * narrow, ref: { doc: 'sp22', clause: 'T Б.2, T Б.3, (Б.1)' } };
}

// ---- frost

/** Frost lifting a steel pile by its shaft, kN; none in gravel, nor in sand high above the water. */
export function heave(soil: KnownSoil, shaft: number, frozen: number, water: GroundWater = 'usual'): Allowed {
  const table = SP22.heave.value[SP22.heaveLine.value[soil][water]];
  const { steel, simple } = SP22.heaveFactor.value;
  const isCalm = soil === 'gravel' || (water === 'dry' && SP22.heaveNever.value.includes(soil));
  const k = isCalm || frozen <= 0 ? 0 : interpolate(table, frozen);
  return {
    value: k * steel * simple * Math.PI * shaft * frozen,
    how: `${n(k)} × ${steel} × ${simple} × π × ${n(shaft, 3)} × ${n(frozen)}`,
    ref: { doc: 'sp22', clause: '(6.35), T 6.12' },
  };
}

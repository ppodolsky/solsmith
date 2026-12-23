import { EN1997, FEEL, IBC2024, NBC2020, RU_FROST, SP22, SP24 } from '../library';
import { interpolate, n, PSF, RAD, rowAt } from '../math';
import type { Allowed, CodeId, KnownSoil, Ref, SoilId } from '../types';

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
}
/** kN. */
interface Bearing {
  readonly down: Allowed;
  readonly up: Allowed;
  /** Against frost pulling it out of the soil that has not frozen. */
  readonly grip: Allowed;
}

const UNDER_WATER = FEEL.underWater.value;
const isSandy = (soil: KnownSoil) => SP22.strength.value[soil].sandy;

/** How deep a blade has to be, in the unit of its diameter. */
export const leastDepth = (soil: KnownSoil, blade: number): number =>
  SP24.leastDepth.value[soil === 'gravel' || soil === 'sand' ? 'sandy' : 'other'] * blade;

// ---- Russia

function russian(soil: KnownSoil, p: ScrewPile): Bearing {
  const s = SP22.strength.value[soil];
  const less = SP22.strengthFactor.value;
  const c = s.c / less.c;
  const [a1, a2] = rowAt(SP24.bearing.value, s.phi / (s.sandy ? less.sand : less.other)) as [number, number];
  const pressure = a1 * c + a2 * UNDER_WATER * p.depth;
  const long = Math.max(0, p.depth - p.blade);
  const column = SP24.shaftColumn.value[soil];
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
  const pulledFactor = SP24.pulledFactor.value.find(([more]) => p.count > more)![1];
  return {
    down: bears(p.pulled ? work.both : work.pressed, all, SP24.pressedFactor.value),
    up: bears(work.both, ring, pulledFactor),
    grip: bears(work.pulled, ring, SP22.heaveHolds.value, rubFrom(p.frozen ?? 0)),
  };
}

// ---- the rest: the soil under (or over) the blade alone

/** Of a blade in sand, by Terzaghi. */
export function bladeFactor(phi: number): number {
  const p = phi * RAD;
  const a = Math.exp((0.75 * Math.PI - p / 2) * Math.tan(p));
  return (FEEL.blade.value.nq * a ** 2) / (2 * Math.cos(Math.PI / 4 + p / 2) ** 2);
}

type Other = Exclude<CodeId, 'ru'>;
/** Part of the full strength that may be used, pressed and pulled. */
const SHARE: Readonly<Record<Other, { down: number; up: number; ref: Ref }>> = {
  us: { down: IBC2024.pileShare.value, up: IBC2024.pileShare.value, ref: { doc: 'ibc2024', clause: IBC2024.pileShare.clause } },
  ca: { ...NBC2020.pileShare.value, ref: { doc: 'nbc2020', clause: NBC2020.pileShare.clause } },
  eu: { ...EN1997.share.value, ref: { doc: 'en1997', clause: EN1997.share.clause } },
};

function blade(code: Other, soil: KnownSoil, p: ScrewPile): Bearing {
  const s = FEEL.strength.value[soil];
  const { nc } = FEEL.blade.value;
  const [what, pressure] =
    'cu' in s
      ? [`${nc} × ${s.cu}`, nc * s.cu]
      : [`${n(bladeFactor(s.phi))} × ${UNDER_WATER} × ${n(p.depth)}`, bladeFactor(s.phi) * UNDER_WATER * p.depth];
  const { ref, down, up } = SHARE[code];
  const all = (Math.PI * p.blade ** 2) / 4;
  const ring = all - (Math.PI * p.shaft ** 2) / 4;
  const bears = (part: number, area: number): Allowed => ({ value: part * pressure * area, how: `${part} × ${what} × ${n(area, 4)}`, ref });
  return { down: bears(down, all), up: bears(up, ring), grip: bears(FEEL.frostGrip.value, ring) };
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

/** How deep the soil freezes under something not heated, m, in a town of the Russian list; null when the code wants more than a formula. */
export function frostDepth(town: string | undefined, soil: SoilId): number | null {
  const index = town === undefined ? undefined : RU_FROST.get(town);
  if (index === undefined) return null;
  const usual = SP22.frostBySoil.value[soil] * Math.sqrt(index);
  return usual > SP22.frostLimit.value ? null : SP22.frostUnheated.value * usual;
}

/** Frost lifting a steel pile by its shaft, kN; none in gravel. */
export function heave(soil: KnownSoil, shaft: number, frozen: number): Allowed {
  const table = SP22.heave.value[soil === 'soft' || soil === 'sandyLoam' ? 'wet' : 'moist'];
  const { steel, simple } = SP22.heaveFactor.value;
  const k = soil === 'gravel' || frozen <= 0 ? 0 : interpolate(table, frozen);
  return {
    value: k * steel * simple * Math.PI * shaft * frozen,
    how: `${n(k)} × ${steel} × ${simple} × π × ${n(shaft, 3)} × ${n(frozen)}`,
    ref: { doc: 'sp22', clause: '(6.35), T 6.12' },
  };
}

// ---- from the side

/**
 * kN that push the head of a long pile over, `arm` m above the ground, when its shaft bends at `moment`
 * kN·m; Broms 1964. The soil presses back with 9 cu below 1.5 shafts in clay, with 3 Kp γ z in sand.
 */
export function sidePush(soil: KnownSoil, shaft: number, arm: number, moment: number): number {
  const s = FEEL.strength.value[soil];
  const bends = (H: number) => {
    if ('cu' in s) return H * (arm + 1.5 * shaft + (0.5 * H) / (9 * s.cu * shaft));
    const kp = Math.tan(Math.PI / 4 + (s.phi * RAD) / 2) ** 2;
    return H * (arm + (2 / 3) * Math.sqrt(H / (1.5 * kp * UNDER_WATER * shaft)));
  };
  let [low, high] = [0, 1000];
  for (let i = 0; i < 40; i++) {
    const mid = (low + high) / 2;
    if (bends(mid) < moment) low = mid;
    else high = mid;
  }
  return low;
}

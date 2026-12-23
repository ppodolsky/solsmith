import { type CodeId, type WarmPart } from '@buildkit/norms';
import { airLambda, FILMS, isFilm, SOLIDS, type Layer } from '@buildkit/physics';
import { stuffOf, type Material } from '../materials/materials';
import type { Role } from '../model/model';
import type { Face } from './envelope';
import type { Slice } from './stack';

type Find = (id: string) => Material | undefined;

/** Conductivity of a film: it lies in the way of vapour, not of heat. */
const FILM = 0.4;
/** mg of vapour through a metre of still air, an hour and a pascal: what Russian codes count in. */
const AIR_RU = 0.72;
/** mm of air behind a cladding that is enough for wind to blow through. */
const VENTED = 15;
/** Better than this it is there for the heat, W/(m·K). */
const INSULATES = 0.09;

export const lambdaOf = (m: Material, code: CodeId): number => {
  if (m.lambda) return m.lambda;
  const stuff = stuffOf(m);
  if (isFilm(stuff)) return FILM;
  const { lambda, sp50 } = SOLIDS[stuff].value as (typeof SOLIDS)['eps']['value'] | { lambda: number; sp50?: undefined };
  return code === 'ru' && sp50 ? sp50[1] : lambda;
};
/** m of still air that would hold vapour back as much. */
export function airOf(m: Material, thickness: number, code: CodeId): number {
  const stuff = stuffOf(m);
  if (isFilm(stuff)) return FILMS[stuff].value.sd;
  const { mu, sp50 } = SOLIDS[stuff].value as { mu: number; sp50?: readonly [number, number, number] };
  return ((code === 'ru' && sp50 ? (sp50[2] ? AIR_RU / sp50[2] : 1e6) : mu) * thickness) / 1000;
}

/** A slice of a surface as physics takes it, and what it is. */
export interface WarmLayer extends Layer {
  readonly material: string | null;
  readonly role: Role | null;
  readonly ids: readonly string[];
  readonly crossedBy?: { readonly material: string; readonly share: number };
}
export interface Pie {
  readonly layers: readonly WarmLayer[];
  /** Air blows between them and what lies further out, which does not count. */
  readonly isVented: boolean;
  readonly beyond: readonly WarmLayer[];
}

/** Layers of a surface from the room outwards; `beyond` a vented gap nothing holds the heat. */
export function pieOf(face: Pick<Face, 'kind' | 'slices'>, code: CodeId, find: Find): Pie {
  const heat = face.kind === 'wall' ? 'side' : face.kind === 'floor' || face.kind === 'slab' ? 'down' : 'up';
  const all = face.slices.map((s) => layerOf(s, heat, code, find));
  const warm = all.map((l) => l.material !== null && l.lambda < INSULATES && l.thickness > 5);
  const main = warm.includes(true)
    ? warm.lastIndexOf(true)
    : // no insulation: then what is thickest
      all.reduce((best, l, i) => (l.material !== null && l.thickness > (all[best]?.thickness ?? 0) ? i : best), 0);
  const gap = all.findIndex((l, i) => i > main && l.material === null && l.thickness >= VENTED && i < all.length - 1);
  // over an insulated ceiling is an attic, under a floor on joists the open
  const isOpen = face.kind === 'ceiling' || face.kind === 'floor';
  if (gap === -1) return { layers: all, isVented: isOpen, beyond: [] };
  return { layers: all.slice(0, gap), isVented: true, beyond: all.slice(gap) };
}

function layerOf(s: Slice, heat: 'up' | 'side' | 'down', code: CodeId, find: Find): WarmLayer {
  const m = s.material === null ? null : (find(s.material) ?? null);
  const by = s.crossed && find(s.crossed.material);
  return {
    material: m?.id ?? null,
    role: s.role,
    ids: s.ids,
    thickness: s.thickness,
    lambda: m ? lambdaOf(m, code) : airLambda(s.thickness, heat),
    sd: m ? airOf(m, s.thickness, code) : 0.01,
    ...(s.crossed &&
      by && {
        crossedBy: { material: by.id, share: s.crossed.share },
        studs: { of: `${by.id} ${s.crossed.role}`, share: s.crossed.share, lambda: lambdaOf(by, code) },
      }),
  };
}

/** Which rules a face goes by. */
export const partOf = (face: Pick<Face, 'kind'>): WarmPart => face.kind;

/** Layers as somebody would name them: what is cut in two by a lintel or a batten is one. */
export function plainLayers(layers: readonly WarmLayer[]): readonly WarmLayer[] {
  const out: WarmLayer[] = [];
  for (const l of layers) {
    const last = out.at(-1);
    if (last && last.material === l.material && (l.material !== null || !last.crossedBy || !l.crossedBy))
      out[out.length - 1] = { ...(l.crossedBy && !last.crossedBy ? l : last), thickness: last.thickness + l.thickness, sd: last.sd + l.sd, ids: [...new Set([...last.ids, ...l.ids])] }; // prettier-ignore
    else out.push(l);
  }
  return out;
}

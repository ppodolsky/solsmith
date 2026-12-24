import { FRAMES, GLAZING, PANE, SPACERS, WINDOW, type FrameId, type GlazingId, type Glazing, type SpacerId } from '../matter/glazing';

/** Windows: glass by EN 673, and whole with the frame by ISO 10077-1. */
const RAYS = 4 * 5.67e-8 * 283 ** 3; // W/(m²·K) between two black faces at 10 °C
const KELVIN = 283;

/** m²·K/W of a gap between two panes with so many kelvins across it. */
function gapResistance(g: Glazing, isCoated: boolean, across: number): number {
  const { air, argon } = PANE.gas.value;
  const share = g.gas === 'argon' ? PANE.filled.value : 0;
  const mix = (k: keyof typeof air) => share * argon[k] + (1 - share) * air[k];
  const gap = g.gap / 1000;
  const grashof = (9.81 * gap ** 3 * across * mix('density') ** 2) / (KELVIN * mix('viscosity') ** 2);
  const prandtl = (mix('viscosity') * mix('capacity')) / mix('lambda');
  const { factor, power } = PANE.convection.value;
  const moves = Math.max(1, factor * (grashof * prandtl) ** power);
  const plain = PANE.plain.value;
  const rays = RAYS / (1 / plain + 1 / (isCoated ? PANE.coated.value : plain) - 1);
  return 1 / (rays + (moves * mix('lambda')) / gap);
}

/** W/(m²·K) in the middle of the glass. */
export function glassU(id: GlazingId | Glazing): number {
  const g = typeof id === 'string' ? GLAZING[id].value : id;
  const { inside, outside } = PANE.skins.value;
  const { thickness, lambda } = PANE.glass.value;
  const gaps = g.panes - 1;
  let r = inside + outside + (g.panes * thickness) / 1000 / lambda;
  // the colder gap is not the same as the warmer one, but both are close to half of the whole
  for (let i = 0; i < gaps; i++) r += gapResistance(g, i < g.coats, PANE.between.value / gaps);
  return 1 / r;
}

/** What a window is built of. */
export interface WindowBuild {
  readonly glass: GlazingId;
  readonly frame: FrameId;
  readonly spacer: SpacerId;
}
export interface WindowHeat {
  /** W/(m²·K) of all of it, and share of the sun's heat that gets through all of it. */
  readonly u: number;
  readonly g: number;
  /** Of the glass alone, and how much of the window is glass. */
  readonly glassU: number;
  readonly glass: number;
}
/** Of a window `width` by `height`, mm: the smaller it is, the more of it is frame and edges. */
export function windowHeat(b: WindowBuild, width: number, height: number): WindowHeat {
  const frame = FRAMES[b.frame].value;
  const glazing = GLAZING[b.glass].value;
  const sashes = Math.max(1, Math.ceil(width / WINDOW.sash.value - 1e-6));
  const across = Math.max(0, width - (sashes + 1) * frame.width) / 1000;
  const up = Math.max(0, height - 2 * frame.width) / 1000;
  const whole = (width * height) / 1e6;
  const clear = across * up;
  const edge = clear ? 2 * (across + sashes * up) : 0;
  const psi = SPACERS[b.spacer].value[frame.of === 'metal' ? 'metal' : 'usual'][glazing.coats ? 1 : 0];
  const u = glassU(b.glass);
  const glass = clear / whole;
  return {
    u: glass * u + (1 - glass) * frame.u + (edge * psi) / whole,
    g: glass * glazing.g * PANE.slant.value,
    glassU: u,
    glass,
  };
}
/** The same at the size windows are tried at. */
export const triedWindow = (b: WindowBuild): WindowHeat => windowHeat(b, ...WINDOW.tried.value);

/** °C of the glass inside, in its middle; its edges are colder. */
export const glassInside = (u: number, inside: number, outside: number): number =>
  inside - u * PANE.skins.value.inside * (inside - outside);

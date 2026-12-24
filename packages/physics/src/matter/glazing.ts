import { entry } from './entry';

/** What windows are made of, for `heat/window`. */

/** `n`: number of panes, `gap`: mm between them, `coats`: how many of the gaps have a face that holds back heat rays. */
export interface Glazing {
  readonly panes: 1 | 2 | 3;
  readonly gap: number;
  readonly gas: 'air' | 'argon';
  readonly coats: 0 | 1 | 2;
  /** Share of the sun's heat that gets through when it shines straight in. */
  readonly g: number;
}
const glass = (clause: string, what: string, value: Glazing) => entry(clause, what, value);
export const GLAZING = {
  double: glass('SAP 10.2, T 6b', 'two plain panes with air', { panes: 2, gap: 16, gas: 'air', coats: 0, g: 0.76 }),
  doubleWarm: glass('SAP 10.2, T 6b', 'two panes, one coated, with argon', { panes: 2, gap: 16, gas: 'argon', coats: 1, g: 0.63 }),
  tripleWarm: glass('SAP 10.2, T 6b', 'three panes, one coated, with argon', { panes: 3, gap: 12, gas: 'argon', coats: 1, g: 0.57 }),
  tripleBest: glass('usual of makers', 'three panes, two coated, with argon', { panes: 3, gap: 16, gas: 'argon', coats: 2, g: 0.5 }),
} as const;
export type GlazingId = keyof typeof GLAZING;

export const PANE = {
  glass: entry('EN 673, 5.3', 'mm of a pane, and its W/(m·K)', { thickness: 4, lambda: 1 }),
  plain: entry('EN 673, 5.2', 'emissivity of glass without a coating', 0.837),
  coated: entry('usual of soft coatings', 'emissivity of a coated face', 0.03),
  filled: entry('EN 1279', 'share of the gas in a gap, the rest is air', 0.9),
  /** kg/m³, Pa·s, W/(m·K), J/(kg·K). */
  gas: entry('EN 673, T 1', 'at 10 °C: density, viscosity, conductivity, heat capacity', {
    air: { density: 1.232, viscosity: 1.761e-5, lambda: 2.496e-2, capacity: 1008 },
    argon: { density: 1.699, viscosity: 2.164e-5, lambda: 1.684e-2, capacity: 519 },
  }),
  convection: entry('EN 673, 5.3.1', 'of upright glass: factor and power', { factor: 0.035, power: 0.38 }),
  between: entry('EN 673, 5.3', 'K over a gap of two panes, and over both gaps of three', 15),
  skins: entry('EN 673, 5.4', 'resistance of the air at both faces, m²·K/W', { inside: 0.13, outside: 0.04 }),
  slant: entry('ISO 13790, 11.4.2', 'the sun seldom shines straight in: so much less gets through', 0.9),
};

/** W/(m²·K), and mm in sight round the glass: outer frame with sash. */
export const FRAMES = {
  plastic: entry('makers of 70 mm profiles with 5 chambers', 'PVC', { u: 1.3, width: 115, of: 'plastic' }),
  plasticWarm: entry('ift WA-15/2, at most 0.95', 'PVC, 82 mm and more, with foam or 6 chambers', { u: 0.95, width: 115, of: 'plastic' }),
  wood: entry('usual of makers', 'glued softwood, 78 mm', { u: 1.3, width: 115, of: 'wood' }),
  aluminium: entry('usual of makers', 'aluminium with a thermal break', { u: 2, width: 90, of: 'metal' }),
} as const;
export type FrameId = keyof typeof FRAMES;

/** W/(m·K) along the edge of the glass, by its frame, bare and coated. */
export const SPACERS = {
  aluminium: entry('ISO 10077-1, T G.1', 'aluminium or steel between the panes: [plain, coated] glass', {
    usual: [0.06, 0.08],
    metal: [0.08, 0.11],
  }),
  warm: entry('ISO 10077-1, T G.2', 'plastic or thin stainless steel', { usual: [0.05, 0.06], metal: [0.06, 0.08] }),
} as const;
export type SpacerId = keyof typeof SPACERS;

/** The window that is tried when its U is declared, mm; and the widest sash. */
export const WINDOW = {
  tried: entry('EN 14351-1, 4.12', 'mm: what is found for this size stands for all up to 2.3 m²', [1230, 1480]),
  sash: entry('usual of makers', 'mm of a sash at most: wider windows have two or more', 1250),
};

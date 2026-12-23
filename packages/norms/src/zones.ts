/**
 * Wind on closed roofs acts in strips that lie the same in SP 20.13330 (figure В.4) and EN 1991-1-4
 * (figures 7.6–7.8): F at the corners and G between them along the windward edge, H behind, then I;
 * J along the leeward side of a ridge.
 */
export interface Strip {
  readonly F: number;
  readonly G: number;
  readonly H: number;
}

/** Mean over a slope `run` deep whose windward edge is `b` long, for a roof `h` high. */
export function windward(z: Strip, b: number, run: number, h: number): number {
  const e = Math.min(b, 2 * h);
  const strip = Math.min(e / 10, run);
  const corners = Math.min(1, e / 2 / b);
  const edge = z.F * corners + z.G * (1 - corners);
  return (edge * strip + z.H * (run - strip)) / run;
}

/** Mean over the leeward slope: J next to the ridge, I behind it. */
export function leeward(z: { readonly I: number; readonly J: number }, b: number, run: number, h: number): number {
  const strip = Math.min(Math.min(b, 2 * h) / 10, run);
  return (z.J * strip + z.I * (run - strip)) / run;
}

/** Wind along the ridge: mean over the first e/2 from the gable, which its rafters carry. */
export const gableEnd = (z: Strip): number => ((z.F + z.G) / 2) * 0.2 + z.H * 0.8;

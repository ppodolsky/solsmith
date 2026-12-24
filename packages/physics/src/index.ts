/**
 * How things behave, whatever they are called and whatever a code of building says about them:
 *
 * - `matter`: what substances and soils are like, as dictionaries of numbers with their sources;
 * - `mechanics`: the laws for one body — a beam, a section, a blade, a pile in the soil, freezing ground;
 * - `heat`: how heat, vapour and air go through layers and into the ground, what the sun and a borehole give;
 * - `air`: how wind, warmth and fans move air through openings, cracks and ducts, all of them at once;
 * - `statics`: how bodies act on each other — what rests on what, and how a load goes down through them.
 *
 * It knows no roofs, no shops and no codes. `@buildkit/norms` adds how much of a strength may be
 * used, `@buildkit/framing` turns a building into bodies and reads the forces back.
 */
export * from './units';
export * from './matter';
export * from './mechanics';
export * from './heat';
export * from './air';
export * from './statics';

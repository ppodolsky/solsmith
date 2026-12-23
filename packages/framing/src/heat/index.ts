/** How a house keeps its heat: through its surfaces, with its air, from the sun and out of the ground. */
export * from './airing';
export { housesOf, FACE_KINDS, type Envelope, type Face, type FaceKind, type HouseGroup, type Missing, type Unit } from './envelope';
export * from './ground';
export { airOf, lambdaOf, pieOf, plainLayers, type Pie, type WarmLayer } from './layers';
export * from './report';
export { hasSun, sunlight, wayTo, type Sunlight } from './sunlight';
export type { Slice } from './stack';

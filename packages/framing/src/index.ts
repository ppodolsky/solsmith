/**
 * Frames, roofs and surfaces from standard materials: a small 3D model (`model`), generators for
 * roofs and houses, what to buy for it (`takeoff`, `order`), and which of its surfaces building
 * codes regulate (`regulated`; the loads themselves are in `@buildkit/norms`), and whether the
 * what carries a roof bears them (`strength`).
 */
export * as v3 from '@buildkit/geometry/vec3';
export { vec, type Vec3 } from '@buildkit/geometry/vec3';
export * from './materials';
export * from './presets';
export * from './units';
export * from './model';
export * from './geometry';
export * from './solid';
export * from './iso-container';
export * from './parts';
export * from './plan';
export * from './layout';
export * from './generate/builder';
export * from './generate/container';
export * from './generate/fixings';
export * from './generate/piles';
export * from './generate/roof';
export * from './generate/start';
export * from './generate/walls';
export * from './packing';
export * from './takeoff';
export * from './order';
export * from './weight';
export * from './regulated';
export * from './ground';
export * from './stands';
export * from './strength';
export * from './joints';
export * from './guide';
export * from './edit';
export * from './infer';
export * from './swap';
export * from './file';
export * from './world';
export * from './script';

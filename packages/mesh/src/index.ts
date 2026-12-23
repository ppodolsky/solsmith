/**
 * Triangle meshes for 3D printing: open, check, place, and save as STL, OBJ or 3MF. Cutting and
 * combining solids is in `@buildkit/mesh/kernel`, which brings WebAssembly — import it lazily.
 */
export * from './mesh';
export * from './transform';
export * from './primitives';
export * from './io';

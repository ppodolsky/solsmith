/**
 * What is built, and how: a 3D model of sticks, surfaces, boxes and hardware, and everything that is worked out from it.
 *
 * - `materials` what can be bought: sections, sheets, piles, hardware, containers, the standard sizes of each country
 * - `model` the document itself, its geometry, the ground under it, and the ways to change it
 * - `generate` roofs, houses, containers and piles, made of the same parts that are drawn by hand
 * - `strength` whether it stands: reads the model as bodies for `@buildkit/physics` and judges the forces by `@buildkit/norms`
 * - `heat` whether it is warm and dry: layers, air, sun and the ground, by the same model
 * - `air` where air goes in it: ducts, vents, leaks and windows, the wind on them, and closed spaces that have to dry
 * - `protect` where wood gets wet, and what is put on it against that
 * - `joints` and `assembly` what holds the parts together, and the order to put them up in
 * - `order` cutting plan and what to buy, `prices` what it usually costs, `design` the cheapest sizes that hold
 * - `script` the verbs that build, and `file` the model as a file and as text
 * - `presets` groups of objects that are kept, and scripts that ask for sizes and make them
 */
export * as v3 from '@buildkit/geometry/vec3';
export { vec, type Vec3 } from '@buildkit/geometry/vec3';
export * from './materials/materials';
export * from './materials/presets';
export * from './materials/units';
export * from './materials/iso-container';
export * from './materials/parts';
export * from './materials/connectors';
export * from './materials/coatings';
export * from './materials/weight';
export * from './model/model';
export * from './model/geometry';
export * from './model/solid';
export * from './model/plan';
export * from './model/ground';
export * from './model/stands';
export * from './model/pose';
export * from './model/edit';
export { piecesOf, recipeOf } from './model/recipes';
export * from './model/infer';
export * from './model/swap';
export * from './generate/layout';
export * from './generate/builder';
export * from './generate/place';
export * from './generate/container';
export * from './generate/fixings';
export * from './generate/piles';
export * from './generate/roof';
export * from './generate/start';
export * from './generate/coats';
export * from './generate/base';
export * from './generate/walls';
export * from './generate/loop';
export * from './generate/pies';
export * from './generate/ducts';
export { spaceOf, type Space } from './generate/space';
export * from './generate/carry';
export { countOf } from './generate/byhand';
export * from './generate/round';
export * from './generate/bases';
export { lengthOf, placeTerrace, usualTerrace, type PlacedTerrace, type TerraceChoice } from './generate/terrace-choice';
export { SIDES, type Side } from './generate/region';
export * from './heat';
export * from './energy';
export * from './air';
export * from './protect';
export * from './strength/regulated';
export * from './strength';
export * from './joints';
export * from './assembly/guide';
export * from './order/packing';
export * from './order/takeoff';
export * from './order/order';
export * from './sawing';
export * from './prices';
export * from './design';
export * from './script';
export * from './script/mend';
export * from './presets';
export * from './file/file';
export * from './file/world';

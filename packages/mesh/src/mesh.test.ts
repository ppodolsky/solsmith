import { describe, expect, it } from 'vitest';
import { checkMesh, flipFaces, isSound, joinMeshes, meshBounds, meshVolume, sizeOfBounds, splitShells, weld, type Mesh } from './mesh';
import { boxMesh, cylinderMesh } from './primitives';
import {
  compose,
  dropToBed,
  factorsForSize,
  fitsBed,
  mirrorMesh,
  moveMesh,
  rotateMesh,
  rotation,
  scaleMesh,
  transformMesh,
  translation,
} from './transform';

const size = (m: Mesh) => sizeOfBounds(meshBounds(m)!);
const soup = (m: Mesh): Mesh => ({
  positions: Float64Array.from([...m.triangles].flatMap((v) => [...m.positions.subarray(v * 3, v * 3 + 3)])),
  triangles: Uint32Array.from(m.triangles, (_, i) => i),
});

describe('checks', () => {
  it('knows a sound box: 10 × 20 × 30 is 6000 mm³', () => {
    const c = checkMesh(boxMesh(10, 20, 30));
    expect(c).toMatchObject({ triangles: 12, openEdges: 0, flippedEdges: 0, crowdedEdges: 0, watertight: true, insideOut: false });
    expect(c.volume).toBeCloseTo(6000);
    expect(isSound(c)).toBe(true);
  });

  it('measures a cylinder as the prism it is', () => {
    const c = checkMesh(cylinderMesh(10, 5, 96));
    expect(isSound(c)).toBe(true);
    expect(c.volume).toBeCloseTo((96 / 2) * 25 * Math.sin((2 * Math.PI) / 96) * 5, 6);
  });

  it('counts the edges of a hole: a missing triangle opens 3', () => {
    const b = boxMesh(1, 1, 1);
    const c = checkMesh({ ...b, triangles: b.triangles.slice(3) });
    expect(c).toMatchObject({ openEdges: 3, watertight: false });
  });

  it('sees one face turned over, and a whole body inside out', () => {
    const b = boxMesh(1, 1, 1);
    const t = b.triangles.slice();
    [t[1], t[2]] = [t[2]!, t[1]!];
    expect(checkMesh({ ...b, triangles: t })).toMatchObject({ flippedEdges: 3, watertight: false });
    expect(checkMesh(flipFaces(b))).toMatchObject({ watertight: true, insideOut: true });
  });

  it('welds loose triangles into a closed body, exactly or within a tolerance', () => {
    const loose = soup(boxMesh(10, 10, 10));
    expect(checkMesh(loose).watertight).toBe(false);
    expect(weld(loose).positions).toHaveLength(24);
    expect(checkMesh(weld(loose)).watertight).toBe(true);
    const shaky = { ...loose, positions: loose.positions.map((v, i) => v + (i % 7) * 1e-4) };
    expect(checkMesh(weld(shaky)).watertight).toBe(false);
    expect(checkMesh(weld(shaky, 0.01)).watertight).toBe(true);
  });

  it('separates shells but keeps a cavity with its body', () => {
    const outer = boxMesh(20, 20, 20);
    const cavity = flipFaces(moveMesh(boxMesh(5, 5, 5), [0, 0, 5]));
    const other = moveMesh(boxMesh(4, 4, 4), [50, 0, 0]);
    const shells = splitShells(joinMeshes([outer, cavity, other]));
    expect(shells.map((s) => Math.round(meshVolume(s))).sort((a, b) => a - b)).toEqual([64, 8000 - 125]);
  });
});

describe('transforms', () => {
  it('applies the first matrix first', () => {
    const m = compose(translation([10, 0, 0]), rotation(2, 90));
    const p = transformMesh({ positions: Float64Array.from([1, 0, 0]), triangles: new Uint32Array() }, m).positions;
    expect([...p]).toEqual([0, 11, 0]);
  });

  it('turns about the middle: 10 × 20 becomes 20 × 10', () => {
    const b = moveMesh(boxMesh(10, 20, 5), [100, 0, 0]);
    const r = rotateMesh(b, 2, 90);
    expect(size(r)).toEqual([20, 10, 5]);
    expect((meshBounds(r)!.min[0] + meshBounds(r)!.max[0]) / 2).toBeCloseTo(100);
  });

  it('keeps a mirrored body right side out', () => {
    const c = checkMesh(mirrorMesh(cylinderMesh(10, 5, 12), 0));
    expect(isSound(c)).toBe(true);
  });

  it('scales to a typed size, on one axis or all', () => {
    const b = boxMesh(10, 20, 30);
    expect(size(scaleMesh(b, factorsForSize(b, 0, 25, false)!))).toEqual([25, 20, 30]);
    expect(size(scaleMesh(b, factorsForSize(b, 0, 25, true)!))).toEqual([25, 50, 75]);
    expect(factorsForSize(b, 0, 0, true)).toBeNull();
  });

  it('drops to the bed and judges the fit', () => {
    expect(meshBounds(dropToBed(moveMesh(boxMesh(1, 1, 1), [0, 0, 7])))!.min[2]).toBe(0);
    expect(fitsBed([100, 100, 100], [256, 256, 256])).toBe('fits');
    expect(fitsBed([200, 100, 10], [150, 250, 250])).toBe('turned');
    expect(fitsBed([10, 10, 300], [256, 256, 256])).toBe('tooBig');
  });
});

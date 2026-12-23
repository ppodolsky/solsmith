import { beforeAll, describe, expect, it } from 'vitest';
import { loadKernel, type Kernel, type KernelError } from './kernel';
import { checkMesh, isEmpty, isSound, meshBounds, meshVolume } from './mesh';
import { boxMesh, cylinderMesh } from './primitives';
import { moveMesh } from './transform';

let kernel: Kernel;
beforeAll(async () => {
  kernel = await loadKernel();
});
const code = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    return (e as KernelError).code;
  }
  return null;
};

describe('solid operations', () => {
  const a = boxMesh(20, 20, 10);
  const b = moveMesh(boxMesh(20, 20, 10), [10, 0, 0]);

  it('adds, takes away and intersects: 4000 each, 2000 shared', () => {
    for (const [op, volume] of [
      ['union', 6000],
      ['subtract', 2000],
      ['intersect', 2000],
    ] as const) {
      const m = kernel.boolean(op, [a, b]);
      expect(isSound(checkMesh(m)), op).toBe(true);
      expect(meshVolume(m), op).toBeCloseTo(volume, 2);
    }
  });

  it('drills a hole through a plate', () => {
    const drill = moveMesh(cylinderMesh(8, 30), [0, 0, -10]);
    const m = kernel.boolean('subtract', [a, drill]);
    expect(isSound(checkMesh(m))).toBe(true);
    expect(meshVolume(m)).toBeCloseTo(4000 - meshVolume(cylinderMesh(8, 10)), 1);
  });

  it('cuts by a plane into two closed parts', () => {
    const { above, below } = kernel.cut(a, [0, 0, 1], 3);
    expect(meshVolume(above)).toBeCloseTo(2800, 2);
    expect(meshVolume(below)).toBeCloseTo(1200, 2);
    expect(meshBounds(above)!.min[2]).toBeCloseTo(3);
    expect(isSound(checkMesh(above)) && isSound(checkMesh(below))).toBe(true);
    expect(isEmpty(kernel.cut(a, [0, 0, 1], 50).above)).toBe(true);
  });

  it('does not swallow a body that takes nothing away', () => {
    expect(code(() => kernel.boolean('subtract', [a, moveMesh(b, [500, 0, 0])]))).toBe('apart');
  });

  it('refuses open meshes and says when nothing is left', () => {
    expect(code(() => kernel.boolean('union', [{ ...a, triangles: a.triangles.slice(3) }, b]))).toBe('input');
    expect(code(() => kernel.boolean('intersect', [a, moveMesh(b, [500, 0, 0])]))).toBe('empty');
  });
});

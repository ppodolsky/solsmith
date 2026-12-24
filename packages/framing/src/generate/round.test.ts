import { describe, expect, it } from 'vitest';
import { inches } from '@buildkit/geometry/units';
import { emptyModel } from '../model/model';
import { findMaterial } from '../materials/presets';
import { feetInches } from '../materials/units';
import { HOUSE_FEET, usualLoop, warmHouse } from './pies';
import { roundHouse, roundLoop } from './round';
import { WALL_KINDS } from './walls';

const find = (id: string) => findMaterial(id, []);
/** Every size said in a spec, with its path. */
const sizes = (v: unknown, path = ''): [string, number][] =>
  typeof v === 'number' ? [[path, v]] : v && typeof v === 'object' ? Object.entries(v).flatMap(([k, x]) => sizes(x, `${path}.${k}`)) : [];

describe('what dialogs offer', () => {
  it('is in whole inches, or eighths of what is thin, where people measure in them', () => {
    for (const wall of WALL_KINDS)
      for (const foot of HOUSE_FEET) {
        const spec = roundHouse(warmHouse(emptyModel('us'), find, wall, foot), 'ftin');
        for (const [path, mm] of sizes(spec)) {
          if (/Layers|topPlates|foamLayers/.test(path)) continue;
          const eighths = mm / inches(1 / 8);
          expect(Math.abs(eighths - Math.round(eighths)), `${path} ${feetInches(mm)}`).toBeLessThan(1e-6);
        }
      }
    const { base, ceiling } = roundHouse(warmHouse(emptyModel('us'), find), 'ftin');
    expect([base!.slab, base!.cushionDepth, base!.pipeStep, ceiling!.above[0]!.thickness!].map(feetInches)).toEqual([
      '4"',
      '8"',
      '6"',
      '8"',
    ]);
  });

  it('is what the command makes by itself where they measure in mm', () => {
    const spec = warmHouse(emptyModel('ca'), find);
    expect(roundHouse(spec, 'mm')).toBe(spec);
  });

  it('is never less pipe in the ground', () => {
    const plain = usualLoop(emptyModel('us'), 'field');
    const round = roundLoop(plain, 'ftin');
    for (const k of ['deep', 'apart', 'length', 'width', 'step', 'depth'] as const) expect(round[k], k).toBeGreaterThanOrEqual(plain[k]);
    expect([round.step, round.depth, round.length].map(feetInches)).toEqual(['3\' 6"', "5'", "66'"]);
    expect(Math.floor(round.width / round.step)).toBe(Math.floor(plain.width / plain.step));
  });
});

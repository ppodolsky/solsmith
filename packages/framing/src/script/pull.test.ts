import { describe, expect, it } from 'vitest';
import { runScript } from '@buildkit/script/run';
import { boundsOf, itemPoints } from '../model/geometry';
import { emptyModel } from '../model/model';
import { finder } from './read';
import { BUILDING, pullsOf, type Project } from './index';

const run = (source: string, on: Project = { name: '', model: emptyModel('eu') }, step = 1) =>
  runScript(source, on, BUILDING, { step }).state;
const pulled = ({ model }: Project, group = 'House') => {
  const id = model.groups.find((g) => g.name === group)!.id;
  return pullsOf(model, model.items.filter((i) => i.group === id).map((i) => i.id)); // prettier-ignore
};
const pull = (p: Project, name: string, group?: string) => pulled(p, group)!.pulls.find((x) => x.name === name)!;
const boxOf = ({ model }: Project) => boundsOf(model.items.flatMap((i) => [...itemPoints(i, finder(model))]))!;

describe('what can be pulled at', () => {
  it('is a length of all of it: its side comes to where it was pulled to', () => {
    for (const turned of ['', 'turn("House")', 'mirror("House", "leftRight"); turn("House", 2)']) {
      const p = run(`house({ length: 6000, width: 4000 }); ${turned}`);
      for (const name of ['length', 'width', 'height']) {
        const { value, at, way, outline } = pull(p, name);
        const next = run(`remake("House", { ${name}: ${value + 500} })`, p, 2);
        const { at: there } = pull(next, name);
        const went = [there.x - at.x, there.y - at.y, there.z - at.z];
        [way.x, way.y, way.z].forEach((w, k) => expect(went[k]).toBeCloseTo(w * 500, 3));
        // as the outline had it
        const [b, points] = [boxOf(next), outline(value + 500).flat()];
        for (const k of ['x', 'y', 'z'] as const) {
          expect(Math.max(...points.map((q) => q[k]))).toBeCloseTo(b.max[k], 3);
          expect(Math.min(...points.map((q) => q[k]))).toBeCloseTo(b.min[k], 3);
        }
      }
    }
  });
  it('is the step of piles, by all the steps there are', () => {
    const p = run('piles({ columns: 4, rows: 1, stepX: 2000 })');
    const { times, way, value } = pull(p, 'stepX', 'Piles');
    expect([times, way.x, value]).toEqual([3, 1, 2000]);
    expect(pulled(p, 'Piles')!.pulls).toHaveLength(1);
  });
  it('is the canopy, the height and the overhang of a roof on either side', () => {
    const p = run('container({ size: "20" }); roof({ shape: "canopy" })');
    const [a, b] = [p, run('mirror("Roof on 20′")', p, 2)].map((x) => pull(x, 'canopySpan', 'Roof on 20′'));
    expect(a!.way.y).toBe(1);
    expect(b!.way.y).toBe(-1);
    expect(pull(p, 'raise', 'Roof on 20′').value).toBe(0);
    expect(pull(p, 'eaves', 'Roof on 20′').way.y).toBe(-1);
  });
  it('is nothing of a part, of two things, or of what was drawn', () => {
    const p = run('house({ length: 6000, width: 4000 }); add({ role: "beam", material: usual().stud, from: [0, 0, 0], to: [900, 0, 0] })');
    expect(pullsOf(p.model, [p.model.items[0]!.id])).toBeNull();
    expect(pullsOf(p.model, p.model.items.map((i) => i.id))).toBeNull(); // prettier-ignore
    expect(pullsOf(p.model, [p.model.items.at(-1)!.id])).toBeNull();
    expect(pullsOf(p.model, [])).toBeNull();
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { continueLabels, useProject } from './store';
import { instantiate, builtInTemplates } from './templates';

const s = () => useProject.getState();
const id = (label: string) => s().design.doc.elements.find((e) => e.label === label)!.id;

beforeEach(() => {
  let now = Date.now();
  vi.spyOn(Date, 'now').mockImplementation(() => (now += 1000)); // slow enough for separate undo steps
  s().reset();
});
afterEach(() => vi.restoreAllMocks());

describe('moving piles on site', () => {
  it('ticking keeps the readings; re-measuring turns them all over at once', () => {
    s().fillDesignReadings();
    const before = s().fieldwork.measurements;
    s().toggleMoved(id('C1'));
    s().toggleMoved(id('C3'));
    s().toggleMoved(id('C4'));
    s().toggleMoved(id('C4')); // ticked by mistake
    expect(s().fieldwork.measurements).toEqual(before);
    s().startRemeasuring();
    const [c1, c3] = [id('C1'), id('C3')];
    for (const m of s().fieldwork.measurements) {
      const touched = [m.a, m.b].some((p) => p === c1 || p === c3);
      expect(m.reading == null).toBe(touched);
      if (touched) expect(m.previous).toBeGreaterThan(0);
    }
    expect(s().fieldwork.moved).toEqual([]);
  });

  it('a new reading at a ticked pile makes its other old readings stale', () => {
    s().fillDesignReadings();
    const c1 = id('C1');
    s().toggleMoved(c1);
    const m = s().fieldwork.measurements.find((x) => x.a === c1 || x.b === c1)!;
    s().updateMeasurement(m.id, { reading: 1234 });
    const mine = s().fieldwork.measurements.filter((x) => x.a === c1 || x.b === c1);
    expect(mine.find((x) => x.id === m.id)).toMatchObject({ reading: 1234, previous: null });
    expect(mine.filter((x) => x.id !== m.id).every((x) => x.reading == null && x.previous != null)).toBe(true);
  });
});

describe('templates', () => {
  it('using one drops readings taken at other piles, and undo brings them back', () => {
    s().fillDesignReadings();
    const n = s().fieldwork.measurements.length;
    s().useTemplate(instantiate(builtInTemplates()[1]!, { head: 200, inset: 0 })!);
    expect(s().fieldwork.measurements).toEqual([]);
    useProject.temporal.getState().undo();
    expect(s().fieldwork.measurements).toHaveLength(n);
  });

  it('continues the numbering and keeps own names', () => {
    const L = (labels: string[], start: number) =>
      continueLabels(
        labels.map((label) => ({ label })),
        start,
      ).map((e) => e.label);
    expect(L(['C1', 'C2', 'C1', 'C2'], 2)).toEqual(['C1', 'C2', 'C3', 'C4']);
    expect(L(['C1', 'C4', 'C1', 'Gate'], 2)).toEqual(['C1', 'C4', 'C3', 'Gate']);
    expect(L(['Gate', 'Gate'], 1)).toEqual(['Gate', 'C2']);
  });
});

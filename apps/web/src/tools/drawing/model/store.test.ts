import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { continueLabels, useProject } from './store';
import { newProject } from './project';
import { instantiate, builtInTemplates } from './templates';

const s = () => useProject.getState();
const id = (label: string) => s().design.doc.elements.find((e) => e.label === label)!.id;

beforeEach(() => {
  let now = Date.now();
  vi.spyOn(Date, 'now').mockImplementation(() => (now += 1000)); // slow enough for separate undo steps
  s().reset();
  useProject.setState(newProject()); // the first-run example: a 20′ container on six piles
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

describe('presets', () => {
  const options = { piles: true, inset: 0, grid: { columns: 3, rows: 2, dx: 3000, dy: 2500, head: 200 } };

  it('using one drops readings taken at other piles, and undo brings them back', () => {
    s().fillDesignReadings();
    const n = s().fieldwork.measurements.length;
    s().useTemplate(instantiate(builtInTemplates()[1]!, options)!);
    expect(s().fieldwork.measurements).toEqual([]);
    useProject.temporal.getState().undo();
    expect(s().fieldwork.measurements).toHaveLength(n);
  });

  it('continues the numbering and keeps own names', () => {
    const L = (labels: string[], start: number) =>
      continueLabels(
        labels.map((label, i) => ({ id: `p${i}`, type: 'pile', point: `pt${i}`, label, head: 200, setout: 'measure' })),
        start,
      ).map((e) => e.label);
    expect(L(['C1', 'C2', 'C1', 'C2'], 2)).toEqual(['C1', 'C2', 'C3', 'C4']);
    expect(L(['C1', 'C4', 'C1', 'Gate'], 2)).toEqual(['C1', 'C4', 'C3', 'Gate']);
    expect(L(['Gate', 'Gate'], 1)).toEqual(['Gate', 'C2']);
  });
});

describe('drawing without piles', () => {
  const shapes = () => s().design.doc;

  it('a new sketch is blank; a rectangle comes with its two dimensions', () => {
    s().reset();
    expect(shapes()).toMatchObject({ points: [], lines: [], elements: [] });
    const points = s().addRectangle({ at: { x: 0, y: 0 } }, { at: { x: 6000, y: 2400 } });
    expect(points).toHaveLength(4);
    expect(shapes().lines).toHaveLength(4);
    expect(
      shapes()
        .constraints.filter((c) => c.kind === 'dx' || c.kind === 'dy')
        .map((c) => 'd' in c && Math.abs(c.d)),
    ).toEqual([6000, 2400]);
    expect(s().addRectangle({ at: { x: 0, y: 0 } }, { at: { x: 0, y: 2400 } })).toBeNull();
  });

  it('circles and texts take no pile numbers and share a point', () => {
    s().reset();
    const centre = s().addCircle({ at: { x: 100, y: 200 } }, 50);
    s().addText({ at: { x: 100, y: 200 }, point: centre }, 'Well', 100);
    s().place('pile', { x: 0, y: 0 });
    expect(shapes().points).toHaveLength(2);
    expect(shapes().elements.map((e) => [e.type, e.label])).toEqual([
      ['circle', ''],
      ['text', 'Well'],
      ['pile', 'C1'],
    ]);
  });

  it('a container preset without piles is its outline only', () => {
    const outline = instantiate(builtInTemplates()[0]!, {
      piles: false,
      inset: 0,
      grid: { columns: 1, rows: 1, dx: 1000, dy: 1000, head: 200 },
    })!;
    expect(outline.backgrounds).toHaveLength(1);
    expect(outline.doc.points).toEqual([]);
  });
});

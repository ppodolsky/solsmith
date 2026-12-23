import { describe, expect, it } from 'vitest';
import type { PileDesign } from './deps';
import { fromInterop, toInterop } from './interop';

const doc: PileDesign = {
  points: [
    { id: 'a', x: 0, y: 0 },
    { id: 'b', x: 1000, y: 0 },
    { id: 'c', x: 500, y: 500 },
  ],
  lines: [{ id: 'l', a: 'a', b: 'b', construction: true }],
  constraints: [],
  elements: [
    { id: 'p', type: 'pile', point: 'a', label: 'C1', head: 200, setout: 'measure' },
    { id: 'o', type: 'circle', point: 'c', label: '', r: 250 },
    { id: 't', type: 'text', point: 'b', label: 'Gate', height: 120 },
  ],
};

describe('exchange document', () => {
  it('carries piles, circles and texts both ways', () => {
    const back = fromInterop(toInterop(doc, 'Plan'), { head: 200 });
    const at = (point: string) => back.points.find((p) => p.id === point)!;
    expect(back.elements).toHaveLength(3);
    expect(back.elements.find((e) => e.type === 'pile')).toMatchObject({ label: 'C1', head: 200 });
    const circle = back.elements.find((e) => e.type === 'circle')!;
    expect(circle).toMatchObject({ r: 250 });
    expect(at(circle.point)).toMatchObject({ x: 500, y: 500 });
    expect(back.elements.find((e) => e.type === 'text')).toMatchObject({ label: 'Gate', height: 120 });
    expect(back.lines).toMatchObject([{ construction: true }]);
  });

  it('keeps the names of points without a pile as texts', () => {
    const back = fromInterop(
      { units: 'mm', name: 'Points', points: [{ id: '1', x: 5, y: 6, label: 'BM1' }], lines: [], constraints: [], piles: [] },
      { head: 200 },
    );
    expect(back.elements).toMatchObject([{ type: 'text', label: 'BM1' }]);
  });
});

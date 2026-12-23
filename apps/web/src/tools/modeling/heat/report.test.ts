import { describe, expect, it } from 'vitest';
import { act, emptyModel, type FramingModel } from '@buildkit/framing';
import { emptySite } from '@buildkit/norms';
import { joined } from '@/project/language';
import { unsaved } from '@/project/sessions';
import { useProject } from '@/project/store';
import { months, ticks } from './axis';
import { heatIn, partsOf } from './report';

const house = (more = {}): FramingModel => {
  const start: FramingModel = { ...emptyModel('ru'), site: { ...emptySite('ru'), code: 'ru', place: 'Москва' } };
  useProject.getState().load(unsaved('f', joined({ name: 'H', model: start }, null)));
  useProject.getState().do([act('house', { warm: true, ...more })]);
  return useProject.getState().model;
};

describe('surfaces of a house', () => {
  it('are told of as one when they are built alike', () => {
    const r = heatIn(house());
    if (typeof r === 'string') throw new Error(r);
    const parts = partsOf(r.faces);
    expect(parts.map((p) => p.kind)).toEqual(['wall', 'ceiling', 'slab']);
    expect(parts[0]!.faces).toHaveLength(4);
    expect(parts.reduce((s, p) => s + p.loss, 0)).toBeCloseTo(r.peaks.surfaces, 6);
    expect(parts[0]!.worst.r).toBe(Math.min(...parts[0]!.faces.map((f) => f.r)));
  });

  it('are worked out once for a model', () => {
    const m = house();
    expect(heatIn(m)).toBe(heatIn(m));
    expect(heatIn({ ...m })).not.toBe(heatIn(m));
  });
});

describe('the axis of a chart', () => {
  it('has round numbers from nothing to over the most', () => {
    expect(ticks(610)).toEqual([0, 250, 500, 750]);
    expect(ticks(9)).toEqual([0, 5, 10]);
    expect(ticks(0)).toEqual([0]);
    for (const most of [0.3, 7, 88, 1234]) expect(ticks(most).at(-1)).toBeGreaterThanOrEqual(most);
  });
  it('has twelve months', () => expect(new Set(months('short')).size).toBe(12));
});

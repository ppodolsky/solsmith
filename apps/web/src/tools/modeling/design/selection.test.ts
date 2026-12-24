import { beforeEach, describe, expect, it } from 'vitest';
import { blank, unsaved } from '@/project/sessions';
import { doing, useProject } from '@/project/store';
import { levelsOf } from './selection';

const model = () => useProject.getState().model;

describe('levelsOf', () => {
  beforeEach(() => useProject.getState().load(unsaved('p', blank())));

  it('goes from a piece to all like it and to the roof it is of', () => {
    doing.now('roof', { on: 'new:20-standard', shape: 'gable' });
    const rafter = model().items.find((i) => i.kind === 'member' && i.role === 'rafter')!;
    const levels = levelsOf(model(), [rafter.id]);
    expect(levels.map((l) => l.kind)).toEqual(['picked', 'alike', 'group']);
    const [picked, alike, whole] = levels.map((l) => l.ids.length);
    expect(picked).toBe(1);
    expect(alike).toBeGreaterThan(1);
    expect(whole).toBeGreaterThan(alike!);
    // seen from the whole there is nothing else to go to
    expect(levelsOf(model(), levels.at(-1)!.ids)).toHaveLength(1);
  });

  it('has one step for what stands alone, and none for nothing', () => {
    doing.now('container', { size: '20' });
    expect(levelsOf(model(), [model().items[0]!.id])).toHaveLength(1);
    expect(levelsOf(model(), [])).toEqual([]);
  });
});

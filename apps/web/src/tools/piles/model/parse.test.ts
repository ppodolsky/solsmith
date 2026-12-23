import { describe, expect, it } from 'vitest';
import { sameJson } from '@/lib/same';
import { parseProject, parseTemplate } from './parse';
import { newProject } from './project';

const fieldwork = {
  measurements: [{ id: 'm1', a: 'p1', b: 'p3', reading: 5858, correctionA: null, correctionB: 22 }],
  tolerance: 5,
  pinned: ['p1'],
  parametric: 'derived',
};
const template = { containers: ['20'], head: 200, inset: 0 };
const view = { exaggeration: 20, showLines: false, showConstraints: true };

describe('parseProject', () => {
  it('returns a current project unchanged, also after a trip through jsonb', () => {
    const p = newProject();
    expect(sameJson(parseProject(JSON.parse(JSON.stringify(p))), p)).toBe(true);
  });

  it('opens version 4 (library entries of the previous release), measurements still attached', () => {
    const p = parseProject({ design: { template, edited: false }, fieldwork, view })!;
    expect(p.design.backgrounds).toHaveLength(1);
    expect(p.design.doc.elements).toHaveLength(6);
    expect(p.fieldwork.measurements).toHaveLength(1);
    expect(p.fieldwork.tolerance).toBe(5);
    expect(p.view).toEqual(view);
    // the same every time, or it would look like a change
    expect(sameJson(p, parseProject({ design: { template, edited: false }, fieldwork, view }))).toBe(true);
  });

  it('opens versions 3 and 2', () => {
    const v3 = {
      design: {
        template,
        edited: true,
        piles: [
          { id: 'p1', label: 'A', x: 0, y: 0, setout: 'measure' },
          { id: 'p3', label: 'B', x: 5000, y: 0, setout: 'measure' },
        ],
        constraints: [{ id: 'k1', kind: 'fix', p: 'p1', x: 0, y: 0 }],
      },
      fieldwork,
      view,
    };
    expect(parseProject(v3)!.design.doc.elements.map((e) => e.label)).toEqual(['A', 'B']);
    const v2 = {
      design: {
        template,
        edited: true,
        piles: [
          { id: 'p1', label: 'A', def: { kind: 'fixed', x: 0, y: 0 } },
          { id: 'p3', label: 'B', def: { kind: 'fixed', x: 5000, y: 0 } },
        ],
      },
      fieldwork,
    };
    const p = parseProject(v2)!;
    expect(p.design.doc.points.map((q) => q.x)).toEqual([0, 5000]);
    expect(p.fieldwork.measurements).toHaveLength(1);
  });

  it('drops what points nowhere instead of crashing later', () => {
    const p = newProject();
    const doc = {
      ...p.design.doc,
      points: [...p.design.doc.points, { id: 'bad', x: null, y: 0 }],
      elements: [...p.design.doc.elements, { id: 'e', type: 'pile', point: 'bad', label: 'X', head: 200, setout: 'measure' }],
      constraints: [...p.design.doc.constraints, { id: 'kx', kind: 'distance', a: 'bad', b: 'p1', d: 1 }],
    };
    const fw = { ...p.fieldwork, measurements: [{ id: 'm', a: 'p1', b: 'gone', reading: 1 }], pinned: ['gone'], tolerance: 'x' };
    const out = parseProject({ ...p, design: { ...p.design, doc }, fieldwork: fw })!;
    expect(sameJson(out.design.doc, p.design.doc)).toBe(true);
    expect(out.fieldwork).toMatchObject({ measurements: [], pinned: [], tolerance: 3 });
  });

  it('fills in a missing view and field work', () => {
    const { design } = newProject();
    expect(parseProject({ design })).toMatchObject({ view: { showLines: true }, fieldwork: { measurements: [] } });
  });

  it('says no to anything else', () => {
    for (const x of [null, 1, 'x', [], {}, { design: {} }, { design: { doc: 1, backgrounds: [] } }]) expect(parseProject(x)).toBeNull();
  });

  it('reads templates', () => {
    const { backgrounds, doc } = newProject().design;
    expect(parseTemplate({ backgrounds, doc })?.doc.elements).toHaveLength(6);
    expect(parseTemplate({ nope: 1 })).toBeNull();
  });
});

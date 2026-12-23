import { describe, expect, it } from 'vitest';
import { containerBox, emptyModel, generatePiles, vec, type FramingModel } from '@buildkit/framing';
import { pilesOf } from '@buildkit/pile-field';
import { newProject } from '@/tools/drawing/model/project';
import { planSheetOf, reference } from './above';
import { joined } from './language';
import { findIn } from './store';

const usual = 'ru-pile-screw-108x4';
const turned = (rotation: number) => {
  const { design } = newProject();
  return planSheetOf({ ...design, backgrounds: design.backgrounds.map((b) => ({ ...b, rotation })) }, usual);
};

describe('what a drawing says about the site', () => {
  it('a container at an angle is left out and counted; a quarter turn is not', () => {
    expect(turned(30)).toMatchObject({ skipped: 1, sheet: { boxes: {} } });
    expect(Object.values(turned(90).sheet.boxes)).toMatchObject([{ x: -2438, y: 0, length: 2438, width: 6058 }]);
  });
});

describe('a model that never had a drawing', () => {
  const find = findIn(emptyModel('us'));
  const field = generatePiles(
    { origin: vec(0, 0, 200), columns: 3, rows: 2, stepX: 2000, stepY: 2000, material: 'us-pile-hp10x42', length: 6096, cap: 300 },
    find,
    'g',
    'Piles',
  );
  const box = containerBox('b', '20', 'high', vec(0, 0, 200));
  const across = { ...box, size: vec(box.size.y, box.size.x, box.size.z) };
  const model: FramingModel = { ...emptyModel('us'), items: [...field.items, across], groups: [field.group] };

  it('gets one of its piles and containers, and does not change by it', () => {
    const p = joined({ name: '', model }, null);
    const piles = pilesOf(p.design.doc);
    expect(piles.map(({ x, y }) => [x, y])).toContainEqual([4000, 2000]);
    expect(piles[0]).toMatchObject({ model: 'us-pile-hp10x42', head: 300, above: 200, depth: 5896, label: 'C1' });
    expect(new Set(piles.map((q) => q.label)).size).toBe(6);
    expect(p.design.backgrounds).toMatchObject([{ name: "20'", rotation: 90, offset: { x: 2438, y: 0 } }]);
    expect(p.model.items).toEqual(model.items);
  });

  it('shows its frame under the drawing, each outline once', () => {
    expect(reference(model.items, find)).toBeNull();
    const post = { id: 'x', kind: 'member', role: 'post', material: 'ru-150x150', start: vec(0, 0, 0), end: vec(0, 0, 3000), roll: 0, cutStart: 0, cutEnd: 0 } as const; // prettier-ignore
    expect(reference([post, { ...post, id: 'y' }], find)!.shapes).toMatchObject([{ kind: 'polyline', closed: true, style: 'outline' }]);
  });
});

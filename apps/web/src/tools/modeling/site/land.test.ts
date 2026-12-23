import { describe, expect, it } from 'vitest';
import { containerBox, emptyModel, vec } from '@buildkit/framing';
import { levelRange } from '@buildkit/terrain';
import { SURVEY_FILES } from '@buildkit/terrain/read';
import { exampleLand, followed, levelsAt, zeroOf } from './land';
import { ACCEPT } from './LandCard';

describe('the land of a project', () => {
  const land = exampleLand('Hill');
  const model = { ...emptyModel('ru'), items: [containerBox('b', '20', 'standard', vec(0, 0, 0))], land };

  it('has an example that is a hillside', () => {
    const { min, max } = levelRange(land);
    expect(max - min).toBeGreaterThan(2000);
    expect(max - min).toBeLessThan(5000);
  });

  it('knows what level 0 follows', () => {
    const levels = levelsAt(model, land);
    expect(levels.lowest).toBeLessThan(levels.average);
    for (const z of ['lowest', 'average', 'highest'] as const) expect(followed({ ...model, land: { ...land, zero: levels[z] } })).toBe(z);
    const typed = { ...model, land: { ...land, zero: 5000 } };
    expect([followed(typed), zeroOf(typed)]).toEqual([null, 'highest']);
  });

  it('offers every kind of file it can read', () => {
    expect(ACCEPT.split(',').sort()).toEqual([...SURVEY_FILES].sort());
  });
});

import { beforeEach, describe, expect, it } from 'vitest';
import { emptySite } from '@buildkit/norms';
import type { LoadSite } from '@buildkit/framing';
import { blank, unsaved } from '@/project/sessions';
import { doing, useProject } from '@/project/store';
import { setSite } from '../loads/site';
import { startModel, usePresets } from '../model/presets';
import { differsIn, goAlong, makeDefault } from './defaults';

const MOSCOW: LoadSite = { code: 'ru', ...emptySite('ru'), snow: 1.5, wind: 0.23, soil: 'firm' };
const model = () => useProject.getState().model;
const start = () => useProject.getState().load(unsaved('p', blank()));
/** What the settings do from when they open until they close. */
const changing = (change: () => void) => {
  const before = startModel();
  change();
  goAlong(before);
};

beforeEach(() => {
  usePresets.setState({ own: [], standard: 'ru', site: null });
  start();
});

describe('what new projects start with', () => {
  it('is what the user chose, sizes and place', () => {
    usePresets.setState({ standard: 'eu', site: { ...MOSCOW, margin: 0.5 } });
    start();
    expect(model()).toMatchObject({ preset: 'eu', site: { snow: 1.5, wind: 0.23, soil: 'firm', margin: 0.5 } });
  });

  it('goes to the open project while that is empty, and can be undone there', () => {
    changing(() => usePresets.setState({ standard: 'us', site: MOSCOW }));
    expect(model()).toMatchObject({ preset: 'us', site: MOSCOW });
    useProject.getState().go(0);
    expect(model().preset).toBe('ru');
    expect(model().site).toBeUndefined();
  });

  it('leaves what a project has of its own', () => {
    setSite({ ...MOSCOW, snow: 2.5 });
    doing.now('sizes', 'ca');
    changing(() => usePresets.setState({ standard: 'us', site: MOSCOW }));
    expect(model()).toMatchObject({ preset: 'ca', site: { snow: 2.5 } });
  });

  it('gives a place to a project with things in it only when it had none, and never other sizes', () => {
    doing.now('container', { size: '20' });
    changing(() => usePresets.setState({ standard: 'us', site: MOSCOW }));
    expect(model()).toMatchObject({ preset: 'ru', site: MOSCOW });
    changing(() => usePresets.setState({ site: { ...MOSCOW, snow: 2 } }));
    expect(model().site).toMatchObject({ snow: 1.5 });
  });

  it('can be taken from the open project', () => {
    setSite(MOSCOW);
    doing.now('sizes', 'eu');
    expect(differsIn(model(), startModel())).toEqual({ sizes: true, place: true });
    // there is no place among the defaults to take
    expect(differsIn(startModel(), model())).toEqual({ sizes: true, place: false });
    makeDefault(model());
    expect(startModel()).toMatchObject({ preset: 'eu', site: MOSCOW });
    expect(differsIn(startModel(), model())).toEqual({ sizes: false, place: false });
  });
});

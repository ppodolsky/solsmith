import { describe, expect, it } from 'vitest';
import { airedBases, airReportOf, BUILDING, emptyModel, solidVolume, spaceOf, vec, type DuctSpec } from '@buildkit/framing';
import { runScript } from '@buildkit/script/run';
import { findIn } from '@/project/store';
import { arrowSolid, pictureOf } from './arrows';
import { sideOf, windFrom } from './report';
import { valvesOf } from './valves';

const HOUSE = 'site({ code: "ru", place: "Москва" }); house({ length: 9000, width: 7000, name: "H" });';
const make = (source: string) => runScript(source, { name: '', model: emptyModel('ru') }, BUILDING, { step: 1 }).state.model;

describe('the picture of air', () => {
  it('names winds and sides by the drawing', () => {
    expect([0, 90, 180, 270, 359, 45].map(windFrom)).toEqual(['back', 'right', 'front', 'left', 'back', 'backRight']);
    expect([vec(0, -1, 0), vec(1, 0, 0), vec(0, 0, 1)].map(sideOf)).toEqual(['front', 'right', 'up']);
  });

  it('has arrows that are solid whichever way they point', () => {
    for (const tip of [vec(0, 0, 1000), vec(700, -700, 0), vec(0, 1000, 0)])
      expect(solidVolume(arrowSolid(vec(0, 0, 0), tip))).toBeGreaterThan(0);
  });

  it.each(['left', 'right'])('knows the valve of every outlet with the unit at the %s end', (end) => {
    const m = make(`${HOUSE} ducts({ kind: "recuperator", end: "${end}" });`);
    const spec = m.groups.find((g) => g.made?.by === 'ducts')!.made!.with as unknown as DuctSpec;
    const space = spaceOf(m, airedBases(m)[0]!, findIn(m));
    const valves = valvesOf(spec, space, m.items);
    expect(new Set(valves.map((v) => v!.id)).size).toBe(spec.outlets.length);
    // laid across the house to just where it was asked for
    valves.forEach((v, i) => expect(Math.abs(v!.at.y - spec.outlets[i]!.y)).toBeLessThan(5));
    const flows = valves.map((v) => m.items.find((i) => i.id === v!.id)).map((i) => (i?.kind === 'part' ? i.flow : 0));
    expect(flows).toEqual(spec.outlets.map((o) => o.flow));
  });

  it('shows where air comes in and where it leaves', () => {
    const m = make(`${HOUSE} ducts({ kind: "recuperator" });`);
    const r = airReportOf(m, findIn(m))!;
    const { shapes, spots } = pictureOf(
      m,
      r.days.find((d) => d.day === 'winter')!,
      [],
    );
    expect(new Set(spots.map((s) => s.is))).toEqual(new Set(['in', 'out', 'wind']));
    expect(shapes.filter((s) => s.id.startsWith('air-')).length).toBe(spots.length - 1);
  });
});

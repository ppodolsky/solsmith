import { describe, expect, it } from 'vitest';
import { levelAt, makeLand, swapped } from '../index';
import { readPoints, readSurvey } from './index';

const bytes = (text: string) => new TextEncoder().encode(text);
const points = async (name: string, text: string) => [...(await readSurvey(name, bytes(text))).survey.points];
const THREE = [10, 20, 5, 30, 20, 6, 10, 40, 7];

describe('reading surveys', () => {
  it('understands lists of points as programs write them', async () => {
    expect(await points('a.xyz', '10 20 5\n30 20 6\n10 40 7\n')).toEqual(THREE);
    expect(await points('a.csv', 'x,y,z\n10,20,5\n30,20,6\n10,40,7')).toEqual(THREE);
    // named by its header, in another order
    expect(await points('a.csv', 'Point;Northing;Easting;Elevation\nA;20,0;10,0;5,0\nB;20;30;6\nC;40;10;7')).toEqual(THREE);
    expect(await points('a.csv', '№;Север;Восток;Отметка\n1;20;10;5\n2;20;30;6\n3;40;10;7')).toEqual(THREE);
    // words that only start like an axis
    expect(await points('a.csv', 'name,elev (m),x_m,y_m\n1,5,10,20\n2,6,30,20\n3,7,10,40')).toEqual(THREE);
    expect(await points('a.csv', 'number,x,y,z\n1,10,20,5\n2,30,20,6\n3,10,40,7')).toEqual(THREE);
    // numbered points with codes and no header
    expect(await points('a.txt', '1 10 20 5 grass\n2 30 20 6 grass\n3 10 40 7 edge')).toEqual(THREE);
    // decimal commas between spaces, comments, a broken line
    expect(await points('a.txt', '# scan\n10,0 20,0 5,0\n30,0 20,0 6,0\nx\n10,0 40,0 7,0')).toEqual(THREE);
  });

  it('does not take the number of a point for a coordinate', async () => {
    // gaps in the numbers, and no header
    expect(await points('a.txt', '1 10 20 5\n4 30 20 6\n17 10 40 7')).toEqual(THREE);
    expect(await points('a.csv', 'N,X,Y,Z\n1,10,20,5\n2,30,20,6\n3,10,40,7')).toEqual(THREE);
    // Russian surveyors point X to the north
    expect(await points('a.csv', '№;X;Y;H\n1;20;10;5\n2;20;30;6\n3;40;10;7')).toEqual(THREE);
    expect(await points('a.csv', 'X,Y,Z\n6184200,512300,1\n6184210,512300,2\n6184200,512320,3')).toEqual([512300, 6184200, 1, 512300, 6184210, 2, 512320, 6184200, 3]); // prettier-ignore
    // an order of its own, not a count
    expect(await points('a.txt', '10 20 5 1\n30 20 6 1\n10 40 7 1')).toEqual(THREE);
  });

  it('knows a projected northing by its seven digits', () => {
    const { survey } = readPoints('6184200.1,512300.5,134.1\n6184210.1,512300.5,134.2\n6184200.1,512320.5,134.3');
    expect([...survey.points.slice(0, 3)]).toEqual([512300.5, 6184200.1, 134.1]);
    expect([...swapped(survey).points.slice(0, 2)]).toEqual([6184200.1, 512300.5]);
  });

  it('guesses millimetres from their size', () => {
    expect(readPoints('0 0 100\n20000 0 100\n0 10000 200').unit).toBe(1);
    expect(readPoints('0 0 100\n20 0 100\n0 10 200').unit).toBe(1000);
  });

  it('reads a height grid from the north down, with its gaps', async () => {
    const text = 'ncols 3\nnrows 2\nxllcorner 100\nyllcorner 200\ncellsize 10\nNODATA_value -9999\n1 2 3\n4 5 -9999\n';
    const { survey } = await readSurvey('dem.asc', bytes(text));
    expect([...survey.points.slice(0, 3)]).toEqual([105, 215, 1]);
    expect([...survey.points.slice(9, 12)]).toEqual([105, 205, 4]);
    expect(survey.points.length).toBe(15);
    expect(survey.triangles!.length).toBe(9);
    await expect(
      readSurvey('a.asc', bytes(text.replace('100', '37.1').replace('200', '55.2').replace('10\n', '0.0003\n'))),
    ).rejects.toThrow('format');
  });

  it('reads LandXML: north first, faces, hidden faces, feet', async () => {
    const xml = `<?xml version="1.0"?><LandXML><Units><Imperial linearUnit="USSurveyFoot"/></Units><Surfaces><Surface name="EG"><Definition surfType="TIN">
      <Pnts><P id="1">20 10 5</P><P id="2">20 30 6</P><P id="3">40 10 7</P><P id="4">40 30 8</P></Pnts>
      <Faces><F>1 2 3</F><F i="1">2 4 3</F></Faces></Definition></Surface></Surfaces></LandXML>`;
    const r = await readSurvey('s.xml', bytes(xml));
    expect([...r.survey.points.slice(0, 9)]).toEqual(THREE);
    expect([...r.survey.triangles!]).toEqual([0, 1, 2]);
    expect(r.sure).toBe(true);
    expect(r.unit).toBeCloseTo(304.8006, 4);
  });

  it('takes one surface of LandXML, not what is planned on top of it', async () => {
    const surface = (name: string, up: number) =>
      `<Surface name="${name}"><Definition><Pnts><P id="1">20 10 ${5 + up}</P><P id="2">20 30 ${6 + up}</P><P id="3">40 10 ${7 + up}</P></Pnts><Faces><F>1 2 3</F></Faces></Definition></Surface>`;
    const xml = `<LandXML><Surfaces><Surface name="Empty"/>${surface('Existing', 0)}${surface('Design', 9)}</Surfaces></LandXML>`;
    const r = await readSurvey('s.xml', bytes(xml.replace('<Surface name="Empty"/>', '')));
    expect([...r.survey.points]).toEqual(THREE);
    expect(r.oneOf).toEqual({ name: 'Existing', count: 2 });
  });

  it('takes from a drawing what has a level', async () => {
    const e = (type: string, ...pairs: [number, number | string][]) => [[0, type], ...pairs].map((p) => p.join('\n')).join('\n');
    const dxf = (...es: string[]) =>
      ['0\nSECTION\n2\nHEADER\n9\n$INSUNITS\n70\n6\n0\nENDSEC\n0\nSECTION\n2\nENTITIES', ...es, '0\nENDSEC\n0\nEOF'].join('\n');
    const drawing = dxf(
      e('POINT', [10, 10], [20, 20], [30, 5]),
      e('LINE', [10, 0], [20, 0], [11, 50], [21, 50]), // the frame of the sheet
      e('LWPOLYLINE', [38, 6], [10, 30], [20, 20], [10, 35], [20, 25]),
      e('INSERT', [2, 'SPOT'], [10, 10], [20, 40], [30, 7]),
    );
    const r = await readSurvey('topo.dxf', bytes(drawing));
    expect([...r.survey.points]).toEqual([10, 20, 5, 30, 20, 6, 35, 25, 6, 10, 40, 7]);
    expect(r).toMatchObject({ unit: 1000, sure: true });
    const face = dxf(
      e('3DFACE', [10, 0], [20, 0], [30, 1], [11, 9], [21, 0], [31, 1], [12, 9], [22, 9], [32, 2], [13, 0], [23, 9], [33, 2]),
    );
    expect((await readSurvey('a.dxf', bytes(face))).survey.triangles!.length).toBe(6);
    await expect(readSurvey('a.dxf', bytes(dxf(e('LINE', [10, 0], [20, 0], [11, 5], [21, 5]))))).rejects.toThrow('flat');
  });

  it('stands a scan up when it lies with Y up', async () => {
    // 10 × 10 m, rising by a metre away from the viewer
    const obj = 'v 0 0 0\nv 10 0 0\nv 10 1 -10\nv 0 1 -10\nf 1 2 3 4\n';
    const r = await readSurvey('scan.obj', bytes(obj));
    const land = makeLand(r.survey, { name: '', unit: r.unit });
    expect(levelAt(land, { x: 0, y: 4000 })).toBeCloseTo(400, 0);
  });

  it('says what it cannot read', async () => {
    await expect(readSurvey('a.dwg', bytes('AC1032'))).rejects.toThrow('format');
    await expect(readSurvey('a.csv', bytes('name,price\nx,1'))).rejects.toThrow('empty');
    await expect(readSurvey('a.csv', bytes(''))).rejects.toThrow('empty');
  });
});

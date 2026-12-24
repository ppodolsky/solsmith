import { describe, expect, it } from 'vitest';
import { checkMesh, isSound, meshBounds, meshVolume, type Mesh } from '../mesh';
import { boxMesh, cylinderMesh } from '../primitives';
import { moveMesh } from '../transform';
import { openZip, writeZip } from '../zip';
import { readMeshFile, writeMeshFile, type ImportError, type NamedMesh } from './index';
import { writeStl } from './stl';
import { eachTag } from './xml';

const enc = new TextEncoder();
const bodies: NamedMesh[] = [
  { name: 'Ящик & "co"', mesh: boxMesh(10, 20, 30) },
  { name: 'pin', mesh: moveMesh(cylinderMesh(8, 12, 24), [40, 0, 0]) },
];
const code = async (p: Promise<unknown>) =>
  p.then(
    () => null,
    (e: unknown) => (e as ImportError).code,
  );
const vertices = (m: Mesh) => {
  let s = '';
  for (let i = 0; i < m.positions.length; i += 3)
    s += `<vertex x="${m.positions[i]}" y="${m.positions[i + 1]}" z="${m.positions[i + 2]}"/>`;
  return s;
};
const meshXml = (m: Mesh) => {
  let s = `<mesh><vertices>${vertices(m)}</vertices><triangles>`;
  for (let i = 0; i < m.triangles.length; i += 3)
    s += `<triangle v1="${m.triangles[i]}" v2="${m.triangles[i + 1]}" v3="${m.triangles[i + 2]}"/>`;
  return `${s}</triangles></mesh>`;
};
const CORE = 'xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"';
const PROD = 'xmlns:p="http://schemas.microsoft.com/3dmanufacturing/production/2015/06"';
const pack = (files: Record<string, string>) => writeZip(Object.entries(files).map(([name, text]) => ({ name, data: enc.encode(text) })));

describe('round trips', () => {
  it.each(['3mf', 'obj'] as const)('%s keeps bodies, names and size', async (format) => {
    const back = await readMeshFile(`a.${format}`, await writeMeshFile(format, bodies, 'T'));
    expect(back.bodies.map((b) => b.name)).toEqual(bodies.map((b) => b.name));
    back.bodies.forEach((b, i) => {
      expect(isSound(checkMesh(b.mesh))).toBe(true);
      expect(meshVolume(b.mesh)).toBeCloseTo(meshVolume(bodies[i]!.mesh), 3);
      meshBounds(b.mesh)!.min.forEach((v, k) => expect(v).toBeCloseTo(meshBounds(bodies[i]!.mesh)!.min[k]!, 5));
    });
  });

  it('binary STL keeps the solid, as one body', async () => {
    const file = await writeMeshFile('stl', bodies, '');
    expect(file).toHaveLength(84 + 50 * (12 + 96));
    const back = await readMeshFile('a.stl', file);
    expect(back.bodies).toHaveLength(1);
    expect(isSound(checkMesh(back.bodies[0]!.mesh))).toBe(true);
    expect(back.notes).toEqual(['noUnit']);
  });
});

describe('STL', () => {
  const facet = (a: string, b: string, c: string) =>
    `facet normal 0 0 0\nouter loop\nvertex ${a}\nvertex ${b}\nvertex ${c}\nendloop\nendfacet\n`;
  const [o, x, y, z] = ['0 0 0', '1e1 0 0', '0 10.0 0', '0 0 10'];
  const tetra = facet(o, y, x) + facet(o, x, z) + facet(o, z, y) + facet(x, y, z);

  it('reads ASCII, one body per solid: a 10 mm corner is 1000/6 mm³', async () => {
    const r = await readMeshFile('t.STL', enc.encode(`solid one\n${tetra}endsolid one\nsolid\n${tetra}endsolid\n`));
    expect(r.bodies.map((b) => b.name)).toEqual(['one', 't']);
    expect(meshVolume(r.bodies[0]!.mesh)).toBeCloseTo(1000 / 6, 6);
  });

  it('reads binary files that start with "solid"', async () => {
    const f = writeStl(bodies);
    f.set(enc.encode('solid facet'));
    expect((await readMeshFile('a.stl', f)).bodies[0]!.mesh.triangles.length / 3).toBe(108);
  });

  it('refuses files cut short, and other files', async () => {
    expect(await code(readMeshFile('a.stl', writeStl(bodies).slice(0, -20)))).toBe('damaged');
    expect(await code(readMeshFile('a.stl', enc.encode('hello')))).toBe('format');
    expect(await code(readMeshFile('a.step', enc.encode('hello')))).toBe('format');
  });
});

describe('OBJ', () => {
  it('reads quads, slashes and negative indices', async () => {
    const text =
      'v 0 0 0\nv 1 0 0\nv 1 1 0\nv 0 1 0\nv 0 0 1\nv 1 0 1\nv 1 1 1\nv 0 1 1\nf 4/1/1 3//1 2 1\nf -4 -3 -2 -1\nf 1 2 6 5\nf 2 3 7 6\nf 3 4 8 7\nf 4 1 5 8\n';
    const r = await readMeshFile('cube.obj', enc.encode(text));
    expect(isSound(checkMesh(r.bodies[0]!.mesh))).toBe(true);
    expect(meshVolume(r.bodies[0]!.mesh)).toBeCloseTo(1);
    expect(await code(readMeshFile('x.obj', enc.encode('v 0 0 0\nf 1 2 3\n')))).toBe('damaged');
  });
});

describe('3MF', () => {
  it('applies units, item and component transforms in order', async () => {
    // a 1-inch cube: turned 90° about Z then moved 2 in along X by the component, doubled in Z by the item
    const model = `<?xml version="1.0"?><!-- <object id="9"> --><m:model unit="inch" xmlns:m="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><m:resources>
      <m:object id="1" type="model">${meshXml(boxMesh(1, 3, 1))
        .replaceAll('<', '<m:')
        .replaceAll('<m:/', '</m:')}</m:object>
      <m:object id="2" name="A &gt; B"><m:components><m:component objectid="1" transform="0 1 0 -1 0 0 0 0 1 2 0 0"/></m:components></m:object>
      </m:resources><m:build><m:item objectid="2" transform="1 0 0 0 1 0 0 0 2 0 0 1"/></m:build></m:model>`;
    const r = await readMeshFile('x.3mf', await pack({ '3D/3dmodel.model': model }));
    expect(r.bodies.map((b) => b.name)).toEqual(['A > B']);
    const b = meshBounds(r.bodies[0]!.mesh)!;
    [0.5 * 25.4, -0.5 * 25.4, 25.4].forEach((v, k) => expect(b.min[k]).toBeCloseTo(v, 6));
    [3.5 * 25.4, 0.5 * 25.4, 3 * 25.4].forEach((v, k) => expect(b.max[k]).toBeCloseTo(v, 6));
  });

  it('follows components into other files and leaves modifiers out, as Bambu Studio writes them', async () => {
    const files = {
      '_rels/.rels':
        '<Relationships><Relationship Target="/3D/3dmodel.model" Id="r" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>',
      '3D/3dmodel.model': `<model unit="millimeter" ${CORE} ${PROD} requiredextensions="p"><resources><object id="3"><components>
        <component p:path="/3D/Objects/part_1.model" objectid="1" transform="1 0 0 0 1 0 0 0 1 100 0 0"/>
        <component p:path="/3D/Objects/part_1.model" objectid="2"/></components></object></resources><build><item objectid="3"/></build></model>`,
      '3D/Objects/part_1.model': `<model unit="millimeter" ${CORE}><resources><object id="1">${meshXml(boxMesh(10, 10, 10))}</object><object id="2">${meshXml(boxMesh(1, 1, 1))}</object></resources><build/></model>`,
      'Metadata/model_settings.config':
        '<config><object id="3"><metadata key="name" value="Скоба"/><part id="1" subtype="normal_part"><metadata key="name" value="inner"/></part><part id="2" subtype="modifier_part"></part></object></config>',
    };
    const r = await readMeshFile('x.3mf', await pack(files));
    expect(r.notes).toEqual(['modifiersSkipped']);
    expect(r.bodies.map((b) => b.name)).toEqual(['Скоба']);
    expect(meshBounds(r.bodies[0]!.mesh)!.min[0]).toBe(95);
  });

  it('refuses loops, missing parts, unknown required extensions and damaged packages', async () => {
    const wrap = (body: string, attrs = '') => ({ '3D/3dmodel.model': `<model ${CORE} ${attrs}>${body}</model>` });
    const loop =
      '<resources><object id="1"><components><component objectid="1"/></components></object></resources><build><item objectid="1"/></build>';
    expect(await code(readMeshFile('x.3mf', await pack(wrap(loop))))).toBe('damaged');
    expect(await code(readMeshFile('x.3mf', await pack(wrap('<build><item objectid="7"/></build>'))))).toBe('damaged');
    expect(await code(readMeshFile('x.3mf', await pack(wrap('', 'xmlns:q="urn:locked" requiredextensions="q"'))))).toBe('extension');
    expect(await code(readMeshFile('x.3mf', enc.encode('PK nothing')))).toBe('damaged');
    const good = await writeMeshFile('3mf', bodies, '');
    const middle = good.length >> 1;
    good[middle] = good[middle]! ^ 0xff;
    expect(await code(readMeshFile('x.3mf', good))).toBe('damaged');
  });
});

describe('zip and xml', () => {
  it('stores and finds entries', async () => {
    const z = openZip(await pack({ 'a/ю.txt': 'x'.repeat(10_000) }));
    expect(z.names).toEqual(['a/ю.txt']);
    expect(new TextDecoder().decode(await z.read('a/ю.txt'))).toBe('x'.repeat(10_000));
    expect(await z.read('b')).toBeNull();
  });

  it('is not fooled by ">" inside a value', () => {
    const seen: string[] = [];
    eachTag(`<a x="1>2" y='"'><b/></a>`, (t) => seen.push(`${t.closing ? '/' : ''}${t.name}:${t.attr('x') ?? ''}`));
    expect(seen).toEqual(['a:1>2', 'b:', '/a:']);
  });
});
